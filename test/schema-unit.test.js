import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/errors.js';
import { CONFIG_KEYS, LEGACY_KEYS, parseConfig } from '../src/schema.js';

import { captureError } from './helpers.js';

describe('schema (unit)', () => {
  describe('exported key lists', () => {
    it('supports the rules and metadata keys', () => {
      expect(CONFIG_KEYS).toEqual(['rules', 'metadata']);
    });

    it('rejects every key from the old allow/deny schema by name', () => {
      expect(LEGACY_KEYS).toEqual([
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
      ]);
    });
  });

  describe('parseConfig', () => {
    it('defaults to an empty rules list and metadata map', () => {
      expect(parseConfig({})).toEqual({ rules: [], metadata: {} });
    });

    it('treats undefined or null rules as an empty list', () => {
      expect(parseConfig({ rules: undefined })).toEqual({ rules: [], metadata: {} });
      expect(parseConfig({ rules: null })).toEqual({ rules: [], metadata: {} });
    });

    it('compiles rules in order and preserves their flags', () => {
      const config = parseConfig({ rules: ['*', '!apps/', '!apps/api/'] });

      expect(config.rules.map((rule) => rule.raw)).toEqual(['*', '!apps/', '!apps/api/']);
      expect(config.rules[0].negated).toBe(false);
      expect(config.rules[1].negated).toBe(true);
      expect(config.rules[1].directoryOnly).toBe(true);
      expect(config.rules[2].regex).toBeInstanceOf(RegExp);
    });

    it('does not mutate the input rules array', () => {
      const rules = ['*', '!apps/'];
      const input = { rules };
      const config = parseConfig(input);

      expect(input.rules).toBe(rules);
      expect(input.rules).toEqual(['*', '!apps/']);
      expect(config.rules).not.toBe(rules);
    });

    it('rejects a non-object top level with CONFIG_INVALID', () => {
      for (const value of [null, [], 'rules', 42, true]) {
        const error = captureError(() => parseConfig(value));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID');
        expect(error.message).toBe('config: expected a mapping/object at the top level.');
      }
    });

    it('rejects a rules value that is not an array', () => {
      for (const value of ['*', 42, {}, false]) {
        const error = captureError(() => parseConfig({ rules: value }));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID');
        expect(error.message).toContain('"rules" must be an array of strings.');
      }
    });

    it('rejects unknown keys and names the supported keys', () => {
      const error = captureError(() => parseConfig({ rules: [], allow: [] }));

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_UNKNOWN_KEY');
      expect(error.message).toContain('unknown key "allow"');
      expect(error.message).toContain('"rules" and "metadata"');
    });

    it('reports the source name and rule index for an invalid rule', () => {
      const error = captureError(() =>
        parseConfig({ rules: ['*', '!'] }, 'apps/.structure-lint.yaml'),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_PATTERN');
      expect(error.message).toContain('apps/.structure-lint.yaml: rules[1]');
    });

    it('uses a custom source name on top-level errors', () => {
      const error = captureError(() => parseConfig([], 'manifest'));

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.message).toBe('manifest: expected a mapping/object at the top level.');
    });

    it('rejects each legacy key with a migration message', () => {
      for (const key of LEGACY_KEYS) {
        const error = captureError(() => parseConfig({ [key]: [] }));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_LEGACY_KEY');
        expect(error.message).toContain(`"${key}"`);
        expect(error.message).toContain('README.md');
      }
    });

    it('names every legacy key when several are present', () => {
      const error = captureError(() => parseConfig({ allowDirectories: [], deny: [] }));

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_LEGACY_KEY');
      expect(error.message).toContain('"allowDirectories"');
      expect(error.message).toContain('"deny"');
    });

    it('prefers the legacy-key error when old and unknown keys are mixed', () => {
      const error = captureError(() => parseConfig({ allowDirectories: [], mystery: true }));

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_LEGACY_KEY');
    });
  });
});
