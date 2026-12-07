import { statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { GitError, RootError } from './errors.js';
import { DEFAULT_MANIFEST, loadManifest, parseManifest } from './manifest.js';
import { gitToplevel, listFiles, runGit, samePath } from './scan.js';

export { GitError, LayoutGuardError, ManifestError, RootError } from './errors.js';
export { DEFAULT_MANIFEST } from './manifest.js';

const BASE_ENV_SHA_VARS = ['BASE_SHA', 'GITHUB_BASE_SHA', 'PR_BASE_SHA'];

/**
 * @param {string | undefined | null} explicitRoot
 * @returns {string}
 */
function resolveRoot(explicitRoot) {
  if (explicitRoot === undefined || explicitRoot === null) {
    const toplevel = gitToplevel(process.cwd());
    return toplevel ? path.resolve(toplevel) : process.cwd();
  }

  if (typeof explicitRoot !== 'string' || explicitRoot.trim() === '') {
    throw new RootError('root must be a non-empty path string.', { code: 'ROOT_INVALID' });
  }

  const root = path.resolve(explicitRoot);
  let stats;
  try {
    stats = statSync(root);
  } catch (error) {
    throw new RootError(`root does not exist: ${root}`, {
      code: 'ROOT_NOT_FOUND',
      cause: error,
    });
  }

  if (!stats.isDirectory()) {
    throw new RootError(`root is not a directory: ${root}`, { code: 'ROOT_NOT_DIRECTORY' });
  }

  return root;
}

/**
 * @param {string} candidate
 * @param {string} base
 * @returns {boolean}
 */
function isWithin(candidate, base) {
  return candidate === base || candidate.startsWith(`${base}/`);
}

/**
 * @param {string} directory
 * @returns {number}
 */
function directoryDepth(directory) {
  return directory.split('/').length;
}

/**
 * @param {Iterable<string>} files
 * @returns {Set<string>}
 */
function deriveDirectories(files) {
  const directories = new Set();

  for (const file of files) {
    let directory = path.posix.dirname(file);
    while (directory !== '.' && directory !== '/') {
      directories.add(directory);
      const parent = path.posix.dirname(directory);
      if (parent === directory) {
        break;
      }
      directory = parent;
    }
  }

  return directories;
}

/**
 * @param {string} root
 * @param {string} relativePath
 * @returns {boolean}
 */
function directoryExistsOnDisk(root, relativePath) {
  try {
    return statSync(path.join(root, relativePath)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Resolve the optional base commit. Only an explicitly passed ref is allowed to
 * throw; ambient env vars and guesses are best effort.
 *
 * @param {string} root
 * @param {string | undefined | null} explicitBase
 * @returns {{ ref: string, sha: string } | null}
 */
// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
function resolveBase(root, explicitBase) {
  const toplevel = gitToplevel(root);
  const isRepositoryRoot = toplevel !== null && samePath(toplevel, root);

  if (!isRepositoryRoot) {
    if (explicitBase !== undefined && explicitBase !== null) {
      throw new GitError(`base requires a git worktree at the repository root: ${root}`, {
        code: 'BASE_NOT_GIT_REPOSITORY',
      });
    }
    return null;
  }

  const candidates = [];
  const push = (candidate) => {
    if (
      typeof candidate === 'string' &&
      candidate.trim() !== '' &&
      !candidates.includes(candidate)
    ) {
      candidates.push(candidate);
    }
  };

  push(explicitBase);

  if (explicitBase === undefined || explicitBase === null) {
    for (const name of BASE_ENV_SHA_VARS) {
      push(process.env[name]);
    }
    if (process.env.GITHUB_BASE_REF) {
      push(`origin/${process.env.GITHUB_BASE_REF}`);
      push(process.env.GITHUB_BASE_REF);
    }
  }

  for (const candidate of candidates) {
    const result = runGit(root, ['rev-parse', '--verify', '--quiet', `${candidate}^{commit}`], {
      allowFailure: true,
    });
    if (result && result.status === 0) {
      const sha = result.stdout.trim();
      if (sha !== '') {
        return { ref: candidate, sha };
      }
    }
  }

  if (explicitBase !== undefined && explicitBase !== null) {
    throw new GitError(`cannot resolve base ref "${explicitBase}" in ${root}`, {
      code: 'BASE_NOT_FOUND',
    });
  }

  return null;
}

/**
 * @param {string} root
 * @param {{ ref: string, sha: string }} base
 * @param {string} manifestName
 */
function readManifestAtBase(root, base, manifestName) {
  const result = runGit(root, ['show', `${base.sha}:${manifestName}`], { allowFailure: true });

  if (!result || result.status !== 0) {
    return { status: 'missing' };
  }

  try {
    return {
      status: 'present',
      manifest: parseManifest(JSON.parse(result.stdout), `${manifestName} at ${base.ref}`),
    };
  } catch (error) {
    return { status: 'invalid', error };
  }
}

/**
 * @param {ReturnType<typeof parseManifest>} current
 * @param {ReturnType<typeof parseManifest>} base
 */
function diffLayouts(current, base) {
  const diff = (currentKeys, baseKeys) => {
    const currentSet = new Set(currentKeys);
    const baseSet = new Set(baseKeys);
    return {
      added: [...currentSet].filter((key) => !baseSet.has(key)).sort(),
      removed: [...baseSet].filter((key) => !currentSet.has(key)).sort(),
    };
  };

  return {
    directories: diff(current.directories.keys(), base.directories.keys()),
    rootFiles: diff(current.rootFiles, base.rootFiles),
  };
}

/**
 * Check a repository's directory layout against an allowlist manifest.
 *
 * @param {{
 *   root?: string,
 *   manifest?: string | object,
 *   base?: string | null
 * }} [options]
 * @returns {{
 *   ok: boolean,
 *   root: string,
 *   manifest: { name: string, path: string | null },
 *   base: { ref: string, sha: string, bootstrap: boolean, changes: object | null } | null,
 *   scan: { source: 'git' | 'fs', files: number, directories: number },
 *   declared: { directories: number, rootFiles: number },
 *   errors: Array<{ severity: 'error', code: string, path: string, message: string }>,
 *   warnings: Array<{ severity: 'warning', code: string, path: string, message: string, since?: string }>
 * }}
 */
// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
export function checkLayout(options = {}) {
  const settings = options ?? {};
  const root = resolveRoot(settings.root);
  const loaded = loadManifest(settings.manifest ?? DEFAULT_MANIFEST, { root });
  const layout = loaded.manifest;
  const manifestName = loaded.manifestName;

  const errors = [];
  const warnings = [];
  const addError = (code, target, message) => {
    errors.push({ severity: 'error', code, path: target, message });
  };
  const addWarning = (code, target, message, extra = {}) => {
    warnings.push({ severity: 'warning', code, path: target, message, ...extra });
  };

  const scan = listFiles(root);
  const allPaths = scan.files;
  const allPathSet = new Set(allPaths);

  const baseRef = resolveBase(root, settings.base);
  let baseInfo = null;
  let baseLayout = null;
  let bootstrap = false;

  if (baseRef) {
    let changes = null;

    if (loaded.manifestPath === null) {
      addWarning(
        'BASE_COMPARISON_SKIPPED',
        manifestName,
        'base comparison skipped: the manifest was supplied as an object, so there is no file to read at the base commit.',
      );
    } else {
      const atBase = readManifestAtBase(root, baseRef, manifestName);

      if (atBase.status === 'missing') {
        bootstrap = true;
        addWarning(
          'BASE_MANIFEST_MISSING',
          manifestName,
          `${manifestName} does not exist at ${baseRef.ref}; using the current manifest as the initial baseline.`,
        );
      } else if (atBase.status === 'invalid') {
        addWarning(
          'BASE_MANIFEST_INVALID',
          manifestName,
          `${manifestName} at ${baseRef.ref} is not a valid manifest: ${atBase.error.message}`,
        );
      } else {
        baseLayout = atBase.manifest;
        changes = diffLayouts(layout, baseLayout);
      }
    }

    baseInfo = { ref: baseRef.ref, sha: baseRef.sha, bootstrap, changes };
  }

  // `deny` is absolute: check it before `exclude` so a path cannot be hidden by
  // an exclusion rule.
  for (const deniedPath of layout.deny) {
    const matches = allPaths.filter((candidate) => isWithin(candidate, deniedPath));

    if (matches.length > 0) {
      addError(
        'DENIED_PATH',
        deniedPath,
        `${deniedPath}: denied by ${manifestName} ("deny"). Remove it; a manifest entry cannot override this.`,
      );
    }

    for (const declaredDirectory of layout.directories.keys()) {
      if (isWithin(declaredDirectory, deniedPath)) {
        addError(
          'DENIED_MANIFEST_ENTRY',
          declaredDirectory,
          `${declaredDirectory}: declared in ${manifestName} but inside denied path ${deniedPath}. Remove the entry.`,
        );
      }
    }
  }

  const excluded = (candidate) =>
    layout.exclude.some((excludedPath) => isWithin(candidate, excludedPath));

  const files = new Set(allPaths.filter((candidate) => !excluded(candidate)));
  const directories = deriveDirectories(files);
  const actualRootFiles = [...files].filter((file) => !file.includes('/')).sort();
  const actualRootDirectories = [...directories]
    .filter((directory) => !directory.includes('/'))
    .sort();

  // A new directory is reported at its highest missing ancestor so a single new
  // subtree does not produce one error per nested directory.
  const missingDirectories = [];
  const sortedDirectories = [...directories].sort(
    (left, right) => directoryDepth(left) - directoryDepth(right) || left.localeCompare(right),
  );

  for (const directory of sortedDirectories) {
    if (layout.directories.has(directory)) {
      continue;
    }
    if (layout.deny.some((deniedPath) => isWithin(directory, deniedPath))) {
      continue;
    }
    if (
      layout.openSubtrees.some(
        (openPath) => isWithin(directory, openPath) && directory !== openPath,
      )
    ) {
      continue;
    }
    if (missingDirectories.some((missing) => isWithin(directory, missing))) {
      continue;
    }

    missingDirectories.push(directory);
    addError(
      'DIRECTORY_UNDECLARED',
      directory,
      `${directory}: directory is not declared in ${manifestName}. Add a "directories" entry.`,
    );
  }

  for (const file of actualRootFiles) {
    if (!layout.rootFiles.has(file)) {
      addError(
        'ROOT_FILE_UNDECLARED',
        file,
        `${file}: root-level file is not declared in ${manifestName}. Add it to "rootFiles".`,
      );
    }
  }

  for (const declaredDirectory of layout.directories.keys()) {
    if (excluded(declaredDirectory)) {
      continue;
    }
    if (allPathSet.has(declaredDirectory)) {
      addError(
        'MANIFEST_ENTRY_IS_FILE',
        declaredDirectory,
        `${declaredDirectory}: declared as a directory in ${manifestName}, but it is a file.`,
      );
      continue;
    }
    if (!directories.has(declaredDirectory) && !directoryExistsOnDisk(root, declaredDirectory)) {
      const since =
        baseLayout && baseLayout.directories.has(declaredDirectory) ? baseRef.ref : undefined;
      const hint = since
        ? ` It was declared at ${since}; if this was a rename, declare the new path.`
        : '';
      addWarning(
        'STALE_DIRECTORY',
        declaredDirectory,
        `${declaredDirectory}: stale "directories" entry (directory not present).${hint} Remove it when convenient.`,
        since ? { since } : {},
      );
    }
  }

  for (const declaredFile of layout.rootFiles) {
    if (excluded(declaredFile)) {
      continue;
    }
    if (actualRootDirectories.includes(declaredFile)) {
      addError(
        'ROOT_FILE_IS_DIRECTORY',
        declaredFile,
        `${declaredFile}: declared in "rootFiles", but it is a directory.`,
      );
      continue;
    }
    if (!files.has(declaredFile)) {
      const since = baseLayout && baseLayout.rootFiles.has(declaredFile) ? baseRef.ref : undefined;
      const hint = since ? ` It was declared at ${since}.` : '';
      addWarning(
        'STALE_ROOT_FILE',
        declaredFile,
        `${declaredFile}: stale "rootFiles" entry (file not present).${hint} Remove it when convenient.`,
        since ? { since } : {},
      );
    }
  }

  for (const openPath of layout.openSubtrees) {
    if (allPathSet.has(openPath)) {
      addError(
        'OPEN_SUBTREE_IS_FILE',
        openPath,
        `${openPath}: "openSubtrees" entries must be directories, but it is a file.`,
      );
    } else if (!directories.has(openPath) && !directoryExistsOnDisk(root, openPath)) {
      addWarning(
        'OPEN_SUBTREE_MISSING',
        openPath,
        `${openPath}: "openSubtrees" directory does not exist (typo?).`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    root,
    manifest: { name: manifestName, path: loaded.manifestPath },
    base: baseInfo,
    scan: { source: scan.source, files: files.size, directories: directories.size },
    declared: {
      directories: layout.directories.size,
      rootFiles: layout.rootFiles.size,
    },
    errors,
    warnings,
  };
}
