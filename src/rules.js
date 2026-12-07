import { ConfigError } from './errors.js';

/**
 * Characters that look like gitignore glob syntax but are not part of the
 * supported subset. Rejecting them is safer than silently treating them as
 * literals.
 */
const UNSUPPORTED_GLOB = /[?[\]{}]/;

/**
 * @param {string} segment
 * @returns {string}
 */
function segmentToRegex(segment) {
  let source = '';

  for (const character of segment) {
    if (character === '*') {
      source += '[^/]*';
    } else {
      source += character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }

  return source;
}

/**
 * Compile one rule into an anchored regular expression.
 *
 * Supported syntax:
 * - `*` matches within one path segment (never `/`).
 * - `**` matches zero or more whole segments; a trailing `**` matches every
 *   descendant of the preceding path.
 * - A leading `/` anchors the pattern to the config directory.
 * - A pattern without `/` matches a directory name at any depth.
 * - A trailing `/` marks a directory-only rule.
 *
 * @param {ReturnType<typeof parseRule>} rule
 * @returns {RegExp}
 */
export function compilePattern(rule) {
  if (rule.pattern === '**') {
    return /^.+$/;
  }

  if (!rule.anchored) {
    return new RegExp(`^(?:.*/)?${segmentToRegex(rule.pattern)}$`);
  }

  const segments = rule.pattern.split('/');
  let source = '^';
  let separator = false;

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];

    if (segment === '**') {
      if (index === segments.length - 1) {
        source += separator ? '/.+' : '.+';
        separator = false;
      } else {
        if (separator) {
          source += '/';
        }
        source += '(?:[^/]+/)*';
        separator = false;
      }
      continue;
    }

    if (separator) {
      source += '/';
    }
    source += segmentToRegex(segment);
    separator = true;
  }

  return new RegExp(`${source}$`);
}

/**
 * Validate one pattern and return its compiled form.
 *
 * @param {unknown} value
 * @param {string} where
 * @returns {{
 *   raw: string,
 *   negated: boolean,
 *   pattern: string,
 *   directoryOnly: boolean,
 *   anchored: boolean,
 *   regex: RegExp
 * }}
 */
// eslint-disable-next-line complexity -- parser keeps validation cases together
export function parseRule(value, where) {
  const invalid = (message, code = 'CONFIG_INVALID_PATTERN') => {
    throw new ConfigError(`${where}: ${message}`, { code });
  };

  if (typeof value !== 'string') {
    invalid('expected a string pattern.', 'CONFIG_INVALID_VALUE');
  }
  if (value === '') {
    invalid('pattern must not be empty.');
  }
  if (value !== value.trim()) {
    invalid(`"${value}" has leading or trailing whitespace.`);
  }

  let body = value;
  let negated = false;

  if (body.startsWith('!')) {
    negated = true;
    body = body.slice(1);
    if (body === '') {
      invalid('"!" must be followed by a pattern.');
    }
    if (body.startsWith('!')) {
      invalid('double negation ("!!") is not supported.');
    }
  }

  if (body.includes('\\')) {
    invalid(`"${value}" contains a backslash; use POSIX "/" separators.`);
  }
  if (/^[A-Za-z]:[\\/]/.test(body)) {
    invalid(`"${value}" is an absolute Windows path; patterns must be config-relative.`);
  }
  if (body.startsWith('./')) {
    invalid(`"${value}" starts with "./"; write the bare relative pattern.`);
  }
  if (body.includes('//')) {
    invalid(`"${value}" contains "//"; remove the empty path segment.`);
  }
  if (body.split('/').some((segment) => segment === '.' || segment === '..')) {
    invalid(`"${value}" contains "." or ".."; patterns must stay inside the config directory.`);
  }

  let anchored = false;
  if (body.startsWith('/')) {
    anchored = true;
    body = body.slice(1);
  }

  let directoryOnly = false;
  if (body.endsWith('/')) {
    directoryOnly = true;
    body = body.slice(0, -1);
  }

  if (body === '') {
    invalid(`"${value}" does not contain a pattern.`);
  }
  if (UNSUPPORTED_GLOB.test(body)) {
    invalid(
      `"${value}" uses unsupported glob syntax; only "*" and "**" are supported.`,
      'CONFIG_UNSUPPORTED_PATTERN',
    );
  }
  if (/\*{3,}/.test(body)) {
    invalid(
      `"${value}" contains more than two consecutive "*"; only "*" and "**" are supported.`,
      'CONFIG_UNSUPPORTED_PATTERN',
    );
  }
  if (body.includes('/')) {
    anchored = true;
  }

  const rule = {
    raw: value,
    negated,
    pattern: body,
    directoryOnly,
    anchored,
  };

  return { ...rule, regex: compilePattern(rule) };
}

/**
 * @param {ReturnType<typeof parseRule>} rule
 * @param {string} targetPath config-relative POSIX path
 * @param {{ isDirectory?: boolean }} [options]
 * @returns {boolean}
 */
export function matchesRule(rule, targetPath, { isDirectory = true } = {}) {
  if (rule.directoryOnly && !isDirectory) {
    return false;
  }
  return rule.regex.test(targetPath);
}

/**
 * Evaluate rules in order. Default is allow; the last matching rule wins.
 *
 * @param {Array<ReturnType<typeof parseRule>>} rules
 * @param {string} targetPath
 * @param {{ isDirectory?: boolean }} [options]
 * @returns {{ allowed: boolean, matched: ReturnType<typeof parseRule> | null }}
 */
export function evaluateRules(rules, targetPath, options) {
  let allowed = true;
  let matched = null;

  for (const rule of rules) {
    if (matchesRule(rule, targetPath, options)) {
      allowed = rule.negated;
      matched = rule;
    }
  }

  return { allowed, matched };
}
