import JSON5 from 'json5';
import { parse as parseJsonc, printParseErrorCode } from 'jsonc-parser';
import { parse as parseYaml } from 'yaml';

import { ConfigError } from './errors.js';

/**
 * Config file names in precedence order. Exactly one file per directory is
 * used; the others are reported in a warning and never merged.
 */
export const CONFIG_FILENAMES = [
  '.structure-lint.yaml',
  '.structure-lint.yml',
  '.structure-lint.jsonc',
  '.structure-lint.json5',
  '.structure-lint.json',
];

/**
 * @param {string} file
 * @returns {'yaml' | 'jsonc' | 'json5' | 'json'}
 */
export function formatForFile(file) {
  const lower = file.toLowerCase();

  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) {
    return 'yaml';
  }
  if (lower.endsWith('.jsonc')) {
    return 'jsonc';
  }
  if (lower.endsWith('.json5')) {
    return 'json5';
  }
  if (lower.endsWith('.json')) {
    return 'json';
  }

  throw new ConfigError(
    `${file}: unsupported config format. Expected .yaml, .yml, .jsonc, .json5 or .json.`,
    { code: 'CONFIG_UNSUPPORTED_FORMAT' },
  );
}

/**
 * @param {string} text
 * @param {number} offset
 * @returns {{ line: number, column: number }}
 */
function offsetToPosition(text, offset) {
  const before = text.slice(0, offset);
  const lines = before.split('\n');
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

/**
 * Parse config text. The returned value is still unvalidated; `parseConfig`
 * checks the schema.
 *
 * @param {string} text
 * @param {{ source: string, format: 'yaml' | 'jsonc' | 'json5' | 'json' }} options
 * @returns {unknown}
 */
export function parseConfigText(text, { source, format }) {
  if (format === 'yaml') {
    try {
      return parseYaml(text);
    } catch (error) {
      throw new ConfigError(`${source}: invalid YAML: ${error.message}`, {
        code: 'CONFIG_INVALID_YAML',
        cause: error,
      });
    }
  }

  if (format === 'json5') {
    try {
      return JSON5.parse(text);
    } catch (error) {
      throw new ConfigError(`${source}: invalid JSON5: ${error.message}`, {
        code: 'CONFIG_INVALID_JSON5',
        cause: error,
      });
    }
  }

  const errors = [];
  const value = parseJsonc(text, errors, {
    allowTrailingComma: format === 'jsonc',
    disallowComments: format === 'json',
  });

  if (errors.length > 0) {
    const first = errors[0];
    const { line, column } = offsetToPosition(text, first.offset);
    const problem = printParseErrorCode(first.error);
    const kind = format === 'jsonc' ? 'JSONC' : 'JSON';
    throw new ConfigError(
      `${source}: invalid ${kind} at line ${line}, column ${column}: ${problem}`,
      {
        code: format === 'jsonc' ? 'CONFIG_INVALID_JSONC' : 'CONFIG_INVALID_JSON',
      },
    );
  }

  return value;
}
