import { ConfigError } from './errors.js';
import { parseRule } from './rules.js';

export const CONFIG_KEYS = ['rules', 'metadata'];
const METADATA_KEYS = ['summary', 'dependsOn'];

/**
 * Keys from the previous allow/deny schema. They are rejected by name so a
 * migration cannot silently change the policy.
 */
export const LEGACY_KEYS = [
  'allowDirectories',
  'denyDirectories',
  'allowRootFiles',
  'allowRecursive',
  'skip',
  'directories',
  'rootFiles',
  'deny',
  'openSubtrees',
  'exclude',
  'allowedFiles',
];

/**
 * @param {unknown} raw
 * @returns {raw is Record<string, unknown>}
 */
function isPlainObject(raw) {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

/**
 * Normalize a metadata path. Metadata is documentation only, but a malformed
 * path is still a config error so generated docs cannot point at the wrong
 * directory.
 *
 * @param {unknown} value
 * @param {string} where
 * @returns {string}
 */
function parseMetadataPath(value, where) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ConfigError(`${where}: expected a non-empty path string.`, {
      code: 'CONFIG_INVALID_METADATA_PATH',
    });
  }
  if (
    value.startsWith('./') ||
    value.endsWith('/') ||
    value.startsWith('/') ||
    value.includes('\\') ||
    value === '..' ||
    value.startsWith('../') ||
    value.includes('/../')
  ) {
    throw new ConfigError(
      `${where}: invalid path "${value}". Use a relative path without "./", a trailing slash, or "..".`,
      { code: 'CONFIG_INVALID_METADATA_PATH' },
    );
  }
  return value;
}

/**
 * Validate the optional documentation map. The guard never reads it; docs
 * generators use it to describe directories and dependency direction.
 *
 * @param {unknown} raw
 * @param {string} source
 * @returns {Record<string, { summary?: string, dependsOn?: string[] }>}
 */
// eslint-disable-next-line complexity -- validation branches are intentionally explicit
function parseMetadata(raw, source) {
  if (raw === undefined) {
    return {};
  }
  if (!isPlainObject(raw)) {
    throw new ConfigError(`${source}: "metadata" must be a mapping/object.`, {
      code: 'CONFIG_INVALID_METADATA',
    });
  }

  const metadata = {};

  for (const [rawPath, rawEntry] of Object.entries(raw)) {
    const directory = parseMetadataPath(rawPath, `${source}: metadata`);
    if (!isPlainObject(rawEntry)) {
      throw new ConfigError(`${source}: metadata["${directory}"] must be a mapping/object.`, {
        code: 'CONFIG_INVALID_METADATA',
      });
    }

    for (const key of Object.keys(rawEntry)) {
      if (!METADATA_KEYS.includes(key)) {
        throw new ConfigError(
          `${source}: metadata["${directory}"] has unknown key "${key}". Use "summary" or "dependsOn".`,
          { code: 'CONFIG_INVALID_METADATA' },
        );
      }
    }

    const entry = {};
    if (rawEntry.summary !== undefined) {
      if (typeof rawEntry.summary !== 'string') {
        throw new ConfigError(`${source}: metadata["${directory}"].summary must be a string.`, {
          code: 'CONFIG_INVALID_METADATA',
        });
      }
      entry.summary = rawEntry.summary;
    }

    if (rawEntry.dependsOn !== undefined) {
      if (!Array.isArray(rawEntry.dependsOn)) {
        throw new ConfigError(
          `${source}: metadata["${directory}"].dependsOn must be an array of paths.`,
          { code: 'CONFIG_INVALID_METADATA' },
        );
      }
      entry.dependsOn = rawEntry.dependsOn.map((value, index) =>
        parseMetadataPath(value, `${source}: metadata["${directory}"].dependsOn[${index}]`),
      );
    }

    metadata[directory] = entry;
  }

  return metadata;
}

/**
 * Validate and normalize a parsed configuration object.
 *
 * The schema has two keys: `rules` and optional `metadata`. Rules deny a match;
 * a leading `!` re-allows it. The default is allow, so an empty config is a
 * no-op. Metadata is documentation only and is exposed to docs generators.
 *
 * @param {unknown} raw
 * @param {string} [source] human-readable origin used in error messages
 * @returns {{ rules: Array<ReturnType<typeof parseRule>>, metadata: Record<string, { summary?: string, dependsOn?: string[] }> }}
 */
export function parseConfig(raw, source = 'config') {
  if (!isPlainObject(raw)) {
    throw new ConfigError(`${source}: expected a mapping/object at the top level.`, {
      code: 'CONFIG_INVALID',
    });
  }

  const legacy = Object.keys(raw).filter((key) => LEGACY_KEYS.includes(key));
  if (legacy.length > 0) {
    throw new ConfigError(
      `${source}: the old allow/deny schema is not supported (found ${legacy
        .map((key) => `"${key}"`)
        .join(', ')}). ` +
        'structure-lint now uses a single "rules" list with gitignore semantics: ' +
        '"pattern" denies, "!pattern" re-allows, and the last matching rule wins. ' +
        'See the "Migration" section of README.md.',
      { code: 'CONFIG_LEGACY_KEY' },
    );
  }

  for (const key of Object.keys(raw)) {
    if (!CONFIG_KEYS.includes(key)) {
      throw new ConfigError(
        `${source}: unknown key "${key}". Supported keys are "rules" and "metadata".`,
        { code: 'CONFIG_UNKNOWN_KEY' },
      );
    }
  }

  const described = raw.rules ?? [];
  if (!Array.isArray(described)) {
    throw new ConfigError(`${source}: "rules" must be an array of strings.`, {
      code: 'CONFIG_INVALID',
    });
  }

  const rules = described.map((value, index) => parseRule(value, `${source}: rules[${index}]`));
  const metadata = parseMetadata(raw.metadata, source);

  return { rules, metadata };
}
