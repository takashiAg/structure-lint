import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { ConfigError } from './errors.js';
import { CONFIG_FILENAMES, formatForFile, parseConfigText } from './formats.js';
import { directoryDepth, isWithin } from './paths.js';
import { isIgnoredPath } from './scan.js';
import { parseConfig } from './schema.js';

/**
 * @param {string} absolute
 * @param {string} name repository-relative name used in messages
 * @returns {{ config: ReturnType<typeof parseConfig>, format: string }}
 */
function readConfigFile(absolute, name) {
  let text;

  try {
    text = readFileSync(absolute, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new ConfigError(`${name}: config not found (${absolute}).`, {
        code: 'CONFIG_NOT_FOUND',
        cause: error,
      });
    }
    throw new ConfigError(`${name}: cannot read config: ${error.message}`, {
      code: 'CONFIG_UNREADABLE',
      cause: error,
    });
  }

  const format = formatForFile(name);
  const raw = parseConfigText(text, { source: name, format });

  return { config: parseConfig(raw, name), format };
}

/**
 * @param {string} root absolute check root
 * @returns {{
 *   configs: Array<{ dir: string, file: string, format: string, path: string, config: object }>,
 *   warnings: Array<{ code: string, path: string, message: string }>
 * }}
 */
export function discoverConfigs(root) {
  const configs = [];
  const warnings = [];

  const walk = (relative) => {
    const absolute = relative === '' ? root : path.join(root, relative);

    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }

    const fileNames = new Set(
      entries
        .filter((entry) => entry.isFile() || entry.isSymbolicLink())
        .map((entry) => entry.name),
    );
    const candidates = CONFIG_FILENAMES.filter((name) => fileNames.has(name));

    if (candidates.length > 0) {
      const chosen = candidates[0];
      const ignored = candidates.slice(1);
      const file = relative === '' ? chosen : `${relative}/${chosen}`;

      if (ignored.length > 0) {
        warnings.push({
          code: 'CONFIG_MULTIPLE_CANDIDATES',
          path: file,
          message:
            `${file}: multiple config files exist in this directory; using ${chosen} ` +
            `(precedence order: ${CONFIG_FILENAMES.join(', ')}). Ignoring: ${ignored.join(', ')}. ` +
            'Only one format is read per directory.',
        });
      }

      const loaded = readConfigFile(path.join(absolute, chosen), file);
      configs.push({
        dir: relative,
        file,
        format: loaded.format,
        path: path.join(absolute, chosen),
        config: loaded.config,
      });
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (isIgnoredPath(child)) {
        continue;
      }
      walk(child);
    }
  };

  walk('');

  if (configs.length === 0) {
    throw new ConfigError(
      `no structure-lint config found under ${root}. Create .structure-lint.yaml ` +
        `(or one of: ${CONFIG_FILENAMES.join(', ')}) or pass --manifest <path>.`,
      { code: 'CONFIG_NOT_FOUND' },
    );
  }

  configs.sort(
    (left, right) =>
      directoryDepth(left.dir) - directoryDepth(right.dir) || left.dir.localeCompare(right.dir),
  );

  if (!configs.some((entry) => entry.dir === '')) {
    warnings.push({
      code: 'CONFIG_ROOT_MISSING',
      path: '.',
      message:
        'no config at the check root; directories outside nested config directories are not checked. ' +
        'Add .structure-lint.yaml at the root for a repository-wide policy.',
    });
  }

  return { configs, warnings };
}

/**
 * Load exactly one config file, or accept an inline config object.
 *
 * @param {string} root absolute check root
 * @param {string | object} manifest
 * @returns {{
 *   configs: Array<{ dir: string, file: string, format: string, path: string | null, config: object }>,
 *   warnings: never[]
 * }}
 */
export function loadSingleConfig(root, manifest) {
  if (manifest !== null && typeof manifest === 'object' && !Array.isArray(manifest)) {
    return {
      configs: [
        {
          dir: '',
          file: 'manifest',
          format: 'object',
          path: null,
          config: parseConfig(manifest, 'manifest'),
        },
      ],
      warnings: [],
    };
  }

  if (typeof manifest !== 'string' || manifest.trim() === '') {
    throw new ConfigError('manifest must be a path string or a config object.', {
      code: 'CONFIG_INVALID_OPTION',
    });
  }

  const absolute = path.resolve(root, manifest);
  const relative = path.relative(root, absolute);

  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new ConfigError(`manifest must live inside the check root: ${absolute}`, {
      code: 'CONFIG_OUTSIDE_ROOT',
    });
  }

  const name = relative.split(path.sep).join('/');
  const loaded = readConfigFile(absolute, name);
  const directory = path.posix.dirname(name);

  return {
    configs: [
      {
        dir: directory === '.' ? '' : directory,
        file: name,
        format: loaded.format,
        path: absolute,
        config: loaded.config,
      },
    ],
    warnings: [],
  };
}

/**
 * @param {string} root absolute check root
 * @param {{ manifest?: string | object | null }} options
 */
export function loadConfigs(root, { manifest } = {}) {
  if (manifest !== undefined && manifest !== null) {
    return loadSingleConfig(root, manifest);
  }
  return discoverConfigs(root);
}

/**
 * Configs that apply to a directory, parent first. A config governs paths
 * strictly inside its own directory, mirroring .gitignore files.
 *
 * @param {Array<{ dir: string, file: string, config: object }>} configs
 * @param {string} directory
 */
export function configsForDirectory(configs, directory) {
  return configs
    .filter((entry) =>
      entry.dir === ''
        ? directory !== ''
        : directory !== entry.dir && isWithin(directory, entry.dir),
    )
    .sort(
      (left, right) =>
        directoryDepth(left.dir) - directoryDepth(right.dir) ||
        left.dir.localeCompare(right.dir),
    );
}

/**
 * @param {string} directory
 * @param {string} configDirectory
 * @returns {string}
 */
export function relativeToConfig(directory, configDirectory) {
  return configDirectory === '' ? directory : directory.slice(configDirectory.length + 1);
}
