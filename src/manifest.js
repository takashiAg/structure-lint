import { readFileSync } from 'node:fs';
import path from 'node:path';

import { ManifestError } from './errors.js';

export const DEFAULT_MANIFEST = 'configs/directories.json';

const REQUIRED_KEYS = ['directories', 'rootFiles'];
const OPTIONAL_KEYS = ['deny', 'openSubtrees', 'exclude'];
const KNOWN_KEYS = new Set([...REQUIRED_KEYS, ...OPTIONAL_KEYS]);
const ENTRY_KEYS = new Set(['path', 'summary', 'dependsOn']);

/**
 * Normalize a manifest path to a repository-relative POSIX path.
 *
 * @param {unknown} value
 * @param {string} where
 * @returns {string}
 */
// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
export function normalizePath(value, where) {
  if (typeof value !== 'string') {
    throw new ManifestError(`${where}: expected a string path.`, {
      code: 'MANIFEST_INVALID_PATH',
    });
  }

  let normalized = value.trim();

  while (normalized.startsWith('./')) {
    normalized = normalized.slice(2);
  }
  while (normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }

  if (
    normalized === '' ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:[\\/]/.test(normalized) ||
    normalized.includes('\\') ||
    normalized.includes('//') ||
    normalized.split('/').includes('..')
  ) {
    throw new ManifestError(`${where}: "${value}" is not a repository-relative path.`, {
      code: 'MANIFEST_INVALID_PATH',
    });
  }

  return normalized;
}

function normalizeList(raw, key, source) {
  const seen = new Set();

  return raw.map((value, index) => {
    const normalized = normalizePath(value, `${source}: ${key}[${index}]`);
    if (seen.has(normalized)) {
      throw new ManifestError(`${source}: duplicate entry in "${key}": ${normalized}`, {
        code: 'MANIFEST_DUPLICATE_ENTRY',
      });
    }
    seen.add(normalized);
    return normalized;
  });
}

/**
 * Validate and normalize a parsed manifest object.
 *
 * @param {unknown} raw
 * @param {string} [source]
 * @returns {{
 *   directories: Map<string, { path: string, summary?: string, dependsOn?: string[] }>,
 *   rootFiles: Set<string>,
 *   deny: string[],
 *   openSubtrees: string[],
 *   exclude: string[]
 * }}
 */
// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
export function parseManifest(raw, source = 'manifest') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ManifestError(`${source}: expected a JSON object.`, {
      code: 'MANIFEST_INVALID',
    });
  }

  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) {
      throw new ManifestError(
        `${source}: unknown key "${key}". Expected one of: ${[...KNOWN_KEYS].join(', ')}.`,
        { code: 'MANIFEST_UNKNOWN_KEY' },
      );
    }
  }

  for (const key of REQUIRED_KEYS) {
    if (!Array.isArray(raw[key])) {
      throw new ManifestError(`${source}: "${key}" must be an array.`, {
        code: 'MANIFEST_INVALID',
      });
    }
  }

  const directories = new Map();

  // eslint-disable-next-line complexity -- legacy callback; split in a follow-up.
  raw.directories.forEach((item, index) => {
    const where = `${source}: directories[${index}]`;
    let entry;

    if (typeof item === 'string') {
      entry = { path: item };
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const key of Object.keys(item)) {
        if (!ENTRY_KEYS.has(key)) {
          throw new ManifestError(
            `${where}: unknown key "${key}". Expected one of: path, summary, dependsOn.`,
            { code: 'MANIFEST_UNKNOWN_KEY' },
          );
        }
      }
      if (typeof item.path !== 'string') {
        throw new ManifestError(`${where}.path must be a string.`, {
          code: 'MANIFEST_INVALID_PATH',
        });
      }
      if ('summary' in item && typeof item.summary !== 'string') {
        throw new ManifestError(`${where}.summary must be a string.`, {
          code: 'MANIFEST_INVALID',
        });
      }
      if ('dependsOn' in item) {
        if (!Array.isArray(item.dependsOn)) {
          throw new ManifestError(`${where}.dependsOn must be an array of strings.`, {
            code: 'MANIFEST_INVALID',
          });
        }
        item.dependsOn.forEach((dependency, dependencyIndex) => {
          if (typeof dependency !== 'string') {
            throw new ManifestError(`${where}.dependsOn[${dependencyIndex}] must be a string.`, {
              code: 'MANIFEST_INVALID',
            });
          }
        });
      }
      entry = { ...item };
    } else {
      throw new ManifestError(`${where} must be a string or an object.`, {
        code: 'MANIFEST_INVALID',
      });
    }

    const normalized = normalizePath(entry.path, `${where}.path`);
    if (directories.has(normalized)) {
      throw new ManifestError(`${source}: duplicate directory entry: ${normalized}`, {
        code: 'MANIFEST_DUPLICATE_ENTRY',
      });
    }
    directories.set(normalized, { ...entry, path: normalized });
  });

  const rootFiles = new Set();

  raw.rootFiles.forEach((item, index) => {
    const where = `${source}: rootFiles[${index}]`;
    const normalized = normalizePath(item, where);

    if (normalized.includes('/')) {
      throw new ManifestError(
        `${where} must be a file directly under the repository root: ${normalized}`,
        { code: 'MANIFEST_INVALID_PATH' },
      );
    }
    if (rootFiles.has(normalized)) {
      throw new ManifestError(`${source}: duplicate rootFiles entry: ${normalized}`, {
        code: 'MANIFEST_DUPLICATE_ENTRY',
      });
    }
    rootFiles.add(normalized);
  });

  const lists = {};
  for (const key of OPTIONAL_KEYS) {
    if (!(key in raw)) {
      lists[key] = [];
      continue;
    }
    if (!Array.isArray(raw[key])) {
      throw new ManifestError(`${source}: "${key}" must be an array.`, {
        code: 'MANIFEST_INVALID',
      });
    }
    lists[key] = normalizeList(raw[key], key, source);
  }

  return {
    directories,
    rootFiles,
    deny: lists.deny,
    openSubtrees: lists.openSubtrees,
    exclude: lists.exclude,
  };
}

/**
 * Load and validate a manifest from a path relative to `root`, or accept an
 * already-parsed manifest object.
 *
 * @param {string | object} manifest
 * @param {{ root: string }} options
 * @returns {{ manifest: ReturnType<typeof parseManifest>, manifestPath: string | null, manifestName: string }}
 */
// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
export function loadManifest(manifest = DEFAULT_MANIFEST, { root } = {}) {
  if (manifest && typeof manifest === 'object' && !Array.isArray(manifest)) {
    return {
      manifest: parseManifest(manifest, 'manifest'),
      manifestPath: null,
      manifestName: 'manifest',
    };
  }

  if (typeof manifest !== 'string' || manifest.trim() === '') {
    throw new ManifestError('manifest must be a path string or a manifest object.', {
      code: 'MANIFEST_INVALID_OPTION',
    });
  }

  const resolvedRoot = root ?? process.cwd();
  const manifestPath = path.resolve(resolvedRoot, manifest);
  const manifestName = path.relative(resolvedRoot, manifestPath).split(path.sep).join('/');

  if (
    manifestName === '' ||
    manifestName === '..' ||
    manifestName.startsWith('../') ||
    path.isAbsolute(manifestName)
  ) {
    throw new ManifestError(`manifest must live inside the repository: ${manifestPath}`, {
      code: 'MANIFEST_OUTSIDE_ROOT',
    });
  }

  let text;
  try {
    text = readFileSync(manifestPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new ManifestError(`${manifestName}: manifest not found (${manifestPath}).`, {
        code: 'MANIFEST_NOT_FOUND',
        cause: error,
      });
    }
    throw new ManifestError(`${manifestName}: cannot read manifest: ${error.message}`, {
      code: 'MANIFEST_UNREADABLE',
      cause: error,
    });
  }

  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new ManifestError(`${manifestName}: invalid JSON: ${error.message}`, {
      code: 'MANIFEST_INVALID_JSON',
      cause: error,
    });
  }

  return {
    manifest: parseManifest(raw, manifestName),
    manifestPath,
    manifestName,
  };
}
