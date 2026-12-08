import { statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { configsForDirectory, loadConfigs, relativeToConfig } from './config.js';
import { RootError } from './errors.js';
import { directoryDepth, resolveConfigPath } from './paths.js';
import { matchesRule } from './rules.js';
import { gitToplevel, listFiles } from './scan.js';

export { ConfigError, GitError, LayoutGuardError, RootError } from './errors.js';
export { CONFIG_FILENAMES } from './formats.js';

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
 * @param {string} directory
 * @param {Set<string>} denied
 * @returns {boolean}
 */
function hasDeniedAncestor(directory, denied) {
  let cursor = directory;

  while (cursor.includes('/')) {
    cursor = cursor.slice(0, cursor.lastIndexOf('/'));
    if (denied.has(cursor)) {
      return true;
    }
  }

  return false;
}

/**
 * Flatten metadata from every config into repository-relative entries.
 *
 * @param {Array<{ dir: string, file: string, config: { metadata: Record<string, { summary?: string, dependsOn?: string[] }> } }>} configs
 * @returns {Array<{ path: string, summary?: string, dependsOn: string[], config: string }>}
 */
function collectMetadata(configs) {
  const entries = [];

  for (const source of configs) {
    for (const [relative, metadata] of Object.entries(source.config.metadata)) {
      entries.push({
        path: resolveConfigPath(source.dir, relative),
        ...(metadata.summary === undefined ? {} : { summary: metadata.summary }),
        dependsOn: (metadata.dependsOn ?? []).map((dependency) =>
          resolveConfigPath(source.dir, dependency),
        ),
        config: source.file,
      });
    }
  }

  return entries.sort((left, right) => left.path.localeCompare(right.path));
}

/**
 * Load config and metadata without scanning the repository.
 *
 * @param {{ root?: string, manifest?: string | object | null }} [options]
 * @returns {{
 *   root: string,
 *   configs: Array<{ name: string, dir: string, format: string, rules: number }>,
 *   metadata: Array<{ path: string, summary?: string, dependsOn: string[], config: string }>
 * }}
 */
export function loadConfig(options = {}) {
  const settings = options ?? {};
  const root = resolveRoot(settings.root);
  const loaded = loadConfigs(root, { manifest: settings.manifest });

  return {
    root,
    configs: loaded.configs.map((entry) => ({
      name: entry.file,
      dir: entry.dir,
      format: entry.format,
      rules: entry.config.rules.length,
    })),
    metadata: collectMetadata(loaded.configs),
  };
}

/**
 * Check a repository's directory layout against gitignore-style rules.
 *
 * Every directory is allowed by default. A matching rule denies it; a later
 * matching `!` rule allows it again. A denied directory also denies its
 * descendants, and only the highest denied directory is reported.
 *
 * Files are not checked: the guard is about directory layout. Consequently a
 * config file never needs an exception, and file-only patterns have no effect.
 *
 * @param {{
 *   root?: string,
 *   manifest?: string | object | null
 * }} [options]
 * @returns {{
 *   ok: boolean,
 *   root: string,
 *   config: { name: string, path: string | null },
 *   configs: Array<{ name: string, dir: string, format: string, rules: number }>,
 *   scan: { source: 'git' | 'fs', files: number, directories: number },
 *   rules: { count: number },
 *   errors: Array<{ severity: 'error', code: string, path: string, rule: string | null, config: string | null, message: string }>,
 *   warnings: Array<{ severity: 'warning', code: string, path: string, message: string }>
 * }}
 */
// eslint-disable-next-line complexity -- orchestration keeps one scan pass
export function checkLayout(options = {}) {
  const settings = options ?? {};
  const root = resolveRoot(settings.root);
  const loaded = loadConfigs(root, { manifest: settings.manifest });

  const warnings = loaded.warnings.map((warning) => ({ severity: 'warning', ...warning }));
  const errors = [];

  const scan = listFiles(root);
  const directories = deriveDirectories(scan.files);
  const sortedDirectories = [...directories].sort(
    (left, right) => directoryDepth(left) - directoryDepth(right) || left.localeCompare(right),
  );

  const denied = new Set();

  for (const directory of sortedDirectories) {
    const applicable = configsForDirectory(loaded.configs, directory);
    if (applicable.length === 0) {
      continue;
    }

    let allowed = true;
    let matched = null;

    for (const source of applicable) {
      const relative = relativeToConfig(directory, source.dir);
      for (const rule of source.config.rules) {
        if (matchesRule(rule, relative)) {
          allowed = rule.negated;
          matched = { rule, source };
        }
      }
    }

    if (hasDeniedAncestor(directory, denied)) {
      denied.add(directory);
      continue;
    }

    if (allowed) {
      continue;
    }

    denied.add(directory);
    const relative = matched ? relativeToConfig(directory, matched.source.dir) : directory;
    const suggestion = `!${relative}/`;

    errors.push({
      severity: 'error',
      code: 'DIRECTORY_DENIED',
      path: directory,
      rule: matched ? matched.rule.raw : null,
      config: matched ? matched.source.file : null,
      message:
        `${directory}: denied by rule "${matched ? matched.rule.raw : '(unknown)'}" ` +
        `in ${matched ? matched.source.file : '(unknown config)'}. ` +
        `Add a later "${suggestion}" rule to ${matched ? matched.source.file : 'the config'} to allow it.`,
    });
  }

  errors.sort((left, right) => left.path.localeCompare(right.path));

  const primary = loaded.configs.find((entry) => entry.dir === '') ?? loaded.configs[0];
  const ruleCount = loaded.configs.reduce((total, entry) => total + entry.config.rules.length, 0);

  return {
    ok: errors.length === 0,
    root,
    config: {
      name: primary.file,
      dir: primary.dir,
      path: primary.path ?? null,
    },
    configs: loaded.configs.map((entry) => ({
      name: entry.file,
      dir: entry.dir,
      format: entry.format,
      rules: entry.config.rules.length,
    })),
    metadata: collectMetadata(loaded.configs),
    scan: {
      source: scan.source,
      files: scan.files.length,
      directories: directories.size,
    },
    rules: { count: ruleCount },
    errors,
    warnings,
  };
}
