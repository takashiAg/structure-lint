import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/errors.js';
import { CONFIG_FILENAMES, formatForFile, parseConfigText } from '../src/formats.js';

import { captureError } from './helpers.js';

describe('formats (unit)', () => {
  describe('CONFIG_FILENAMES', () => {
    it('lists every supported config filename in precedence order', () => {
      expect(CONFIG_FILENAMES).toEqual([
        '.structure-lint.yaml',
        '.structure-lint.yml',
        '.structure-lint.jsonc',
        '.structure-lint.json5',
        '.structure-lint.json',
      ]);
    });
  });

  describe('formatForFile', () => {
    it('recognizes .yaml', () => {
      expect(formatForFile('.structure-lint.yaml')).toBe('yaml');
    });

    it('recognizes .yml', () => {
      expect(formatForFile('.structure-lint.yml')).toBe('yaml');
    });

    it('recognizes .jsonc', () => {
      expect(formatForFile('.structure-lint.jsonc')).toBe('jsonc');
    });

    it('recognizes .json5', () => {
      expect(formatForFile('.structure-lint.json5')).toBe('json5');
    });

    it('recognizes .json', () => {
      expect(formatForFile('.structure-lint.json')).toBe('json');
    });

    it('matches extensions case-insensitively', () => {
      expect(formatForFile('CONFIG.YAML')).toBe('yaml');
      expect(formatForFile('nested/Config.Json5')).toBe('json5');
    });

    it('rejects an unsupported extension', () => {
      const error = captureError(() => formatForFile('.structure-lint.toml'));

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_UNSUPPORTED_FORMAT');
      expect(error.message).toContain('.structure-lint.toml');
      expect(error.message).toContain('.yaml');
      expect(error.message).toContain('.json5');
    });
  });

  describe('parseConfigText', () => {
    it('parses YAML into an unvalidated value', () => {
      expect(
        parseConfigText('rules:\n  - "apps/"\n', { source: 'config.yaml', format: 'yaml' }),
      ).toEqual({
        rules: ['apps/'],
      });
    });

    it('parses an empty YAML document as null', () => {
      expect(parseConfigText('', { source: 'config.yaml', format: 'yaml' })).toBeNull();
    });

    it('parses JSONC with comments and trailing commas', () => {
      const text = `{
  // deny the web app
  "rules": ["apps/web/",],
}
`;

      expect(parseConfigText(text, { source: 'config.jsonc', format: 'jsonc' })).toEqual({
        rules: ['apps/web/'],
      });
    });

    it('parses JSON5 with unquoted keys and trailing commas', () => {
      expect(
        parseConfigText("{ rules: ['apps/web/',], }", {
          source: 'config.json5',
          format: 'json5',
        }),
      ).toEqual({ rules: ['apps/web/'] });
    });

    it('parses strict JSON', () => {
      expect(
        parseConfigText('{"rules":["apps/web/"]}', { source: 'config.json', format: 'json' }),
      ).toEqual({ rules: ['apps/web/'] });
    });

    it('does not validate the schema, only the syntax', () => {
      expect(
        parseConfigText('{"allowDirectories":["apps"]}', {
          source: 'config.json',
          format: 'json',
        }),
      ).toEqual({ allowDirectories: ['apps'] });
    });

    it('reports malformed YAML with the source name', () => {
      const error = captureError(() =>
        parseConfigText('rules: [\n', { source: 'broken.yaml', format: 'yaml' }),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_YAML');
      expect(error.message).toMatch(/^broken\.yaml: invalid YAML:/);
    });

    it('reports malformed JSONC with a line and column', () => {
      const error = captureError(() =>
        parseConfigText('{ "rules": [ }', { source: 'broken.jsonc', format: 'jsonc' }),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_JSONC');
      expect(error.message).toMatch(/^broken\.jsonc: invalid JSONC at line 1, column \d+:/);
    });

    it('reports malformed JSON5 with the source name', () => {
      const error = captureError(() =>
        parseConfigText('{ rules: [ }', { source: 'broken.json5', format: 'json5' }),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_JSON5');
      expect(error.message).toMatch(/^broken\.json5: invalid JSON5:/);
    });

    it('reports malformed JSON with a line and column', () => {
      const error = captureError(() =>
        parseConfigText('{ "rules": ["apps/web/"]', { source: 'broken.json', format: 'json' }),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_JSON');
      expect(error.message).toMatch(/^broken\.json: invalid JSON at line 1, column \d+:/);
    });

    it('rejects comments in strict JSON', () => {
      const error = captureError(() =>
        parseConfigText('{\n  // comment\n  "rules": []\n}', {
          source: 'strict.json',
          format: 'json',
        }),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_JSON');
      expect(error.message).toMatch(/^strict\.json: invalid JSON at line 2, column \d+:/);
    });

    it('rejects trailing commas in strict JSON', () => {
      const error = captureError(() =>
        parseConfigText('{"rules":["apps/",]}', { source: 'strict.json', format: 'json' }),
      );

      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_JSON');
    });
  });
});
