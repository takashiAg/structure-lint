import { ConfigError } from './errors.js';
import { parseRule } from './rules.js';

export const CONFIG_KEYS = ['rules'];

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
 * Validate and normalize a parsed configuration object.
 *
 * The schema is deliberately one key: `rules`. Every pattern denies a match;
 * a leading `!` re-allows it. The default is allow, so an empty config is a
 * no-op.
 *
 * @param {unknown} raw
 * @param {string} [source] human-readable origin used in error messages
 * @returns {{ rules: Array<ReturnType<typeof parseRule>> }}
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
        `${source}: unknown key "${key}". The only supported key is "rules".`,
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

  const rules = described.map((value, index) =>
    parseRule(value, `${source}: rules[${index}]`),
  );

  return { rules };
}
