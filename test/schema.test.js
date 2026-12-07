import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/errors.js';
import { parseRule } from '../src/rules.js';
import { parseConfig } from '../src/schema.js';

import { captureError } from './helpers.js';

describe('schema validation', () => {
  const LEGACY_KEYS = [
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

  it('parseConfig accepts a rules list and keeps order', () => {
    const config = parseConfig({ rules: ['*', '!apps/', '!apps/api/'] });

    expect(config.rules.map((rule) => rule.raw)).toEqual(['*', '!apps/', '!apps/api/']);
    expect(config.rules[0].negated).toBe(false);
    expect(config.rules[1].negated).toBe(true);
  });

  it('parseConfig defaults to an empty rules list', () => {
    expect(parseConfig({}).rules).toEqual([]);
  });

  it('parseConfig rejects a non-object top level', () => {
    for (const value of [null, [], 'rules', 42, true]) {
      const error = captureError(
        () => parseConfig(value),
        `expected ${JSON.stringify(value)} to be rejected`,
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID');
    }
  });

  it('parseConfig rejects a rules value that is not an array', () => {
    for (const value of ['*', 42, {}, false]) {
      const error = captureError(() => parseConfig({ rules: value }));
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID');
    }
  });

  it('parseConfig rejects non-string rules', () => {
    for (const value of [1, null, true, [], { pattern: '*' }]) {
      const error = captureError(() => parseConfig({ rules: [value] }));
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_VALUE');
    }
  });

  it('parseConfig rejects unknown keys', () => {
    const error = captureError(() => parseConfig({ rules: [], allow: ['apps'] }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_UNKNOWN_KEY');
  });

  it('parseConfig rejects every key from the old allow/deny schema', () => {
    for (const key of LEGACY_KEYS) {
      const error = captureError(
        () => parseConfig({ [key]: [] }),
        `expected ${key} to raise a migration error`,
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_LEGACY_KEY');
      expect(error.message).toContain(`"${key}"`);
      expect(error.message).toContain('rules');
    }
  });

  it('parseConfig names every old key when several are present', () => {
    const error = captureError(() => parseConfig({ allowDirectories: [], deny: [] }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_LEGACY_KEY');
    expect(error.message).toContain('allowDirectories');
    expect(error.message).toContain('deny');
    expect(error.message).toContain('README.md');
  });

  it('parseConfig rejects object entries from the old schema', () => {
    const error = captureError(() =>
      parseConfig({ rules: [{ path: 'apps', summary: 'applications' }] }),
    );
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_VALUE');
  });

  it('parseConfig accepts documentation metadata', () => {
    const config = parseConfig({
      rules: ['*', '!apps/'],
      metadata: {
        apps: { summary: 'Applications' },
        'apps/api': {
          summary: 'tRPC API',
          dependsOn: ['packages/contracts'],
        },
      },
    });

    expect(config.metadata).toEqual({
      apps: { summary: 'Applications' },
      'apps/api': { summary: 'tRPC API', dependsOn: ['packages/contracts'] },
    });
  });

  it('parseConfig rejects malformed metadata paths and values', () => {
    const cases = [
      { metadata: [] },
      { metadata: { './apps': { summary: 'x' } } },
      { metadata: { 'apps/': { summary: 'x' } } },
      { metadata: { apps: { summary: 42 } } },
      { metadata: { apps: { dependsOn: 'packages' } } },
      { metadata: { apps: { dependsOn: ['../outside'] } } },
      { metadata: { apps: { unknown: true } } },
    ];

    for (const value of cases) {
      const error = captureError(() => parseConfig(value));
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toMatch(/^CONFIG_INVALID_METADATA/);
    }
  });

  it('parseRule accepts the supported pattern forms', () => {
    for (const value of [
      '*',
      '**',
      'apps',
      'apps/',
      '!apps/',
      '/apps',
      '/apps/',
      'src/*',
      'a/**/b',
      '**/generated/',
      'foo bar',
      'v1.0',
    ]) {
      const rule = parseRule(value, 'test');
      expect(rule.raw).toBe(value);
      expect(typeof rule.regex.test).toBe('function');
    }
  });

  it('parseRule records negation, anchoring and directory-only flags', () => {
    const negated = parseRule('!apps/', 'test');
    expect(negated.negated).toBe(true);
    expect(negated.pattern).toBe('apps');
    expect(negated.directoryOnly).toBe(true);
    expect(negated.anchored).toBe(false);

    const anchored = parseRule('/apps/', 'test');
    expect(anchored.anchored).toBe(true);
    expect(anchored.directoryOnly).toBe(true);

    const nested = parseRule('apps/api', 'test');
    expect(nested.anchored).toBe(true);
    expect(nested.directoryOnly).toBe(false);
  });

  it('parseRule rejects empty and malformed negation', () => {
    for (const value of ['', '!', '!!foo']) {
      const error = captureError(
        () => parseRule(value, 'test'),
        `expected ${JSON.stringify(value)} to be rejected`,
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_PATTERN');
    }
  });

  it('parseRule rejects paths that escape the config directory', () => {
    for (const value of ['../foo', 'foo/../bar', './foo', '.', 'foo/.', '/', '//foo']) {
      const error = captureError(
        () => parseRule(value, 'test'),
        `expected ${JSON.stringify(value)} to be rejected`,
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_PATTERN');
    }
  });

  it('parseRule rejects backslashes and Windows absolute paths', () => {
    for (const value of ['foo\\bar', 'C:/foo', 'C:\\foo']) {
      const error = captureError(
        () => parseRule(value, 'test'),
        `expected ${JSON.stringify(value)} to be rejected`,
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_PATTERN');
    }
  });

  it('parseRule rejects empty path segments', () => {
    for (const value of ['foo//bar', 'foo///bar']) {
      const error = captureError(() => parseRule(value, 'test'));
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_PATTERN');
    }
  });

  it('parseRule rejects unsupported glob syntax', () => {
    for (const value of ['?', 'foo?', '[abc]', 'foo[0]', '{a,b}', 'foo***']) {
      const error = captureError(
        () => parseRule(value, 'test'),
        `expected ${JSON.stringify(value)} to be rejected as unsupported glob`,
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_UNSUPPORTED_PATTERN');
    }
  });

  it('parseRule rejects leading and trailing whitespace', () => {
    for (const value of [' foo', 'foo ', ' foo ']) {
      const error = captureError(() => parseRule(value, 'test'));
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.code).toBe('CONFIG_INVALID_PATTERN');
    }
  });

  it('parseConfig reports the failing rule index', () => {
    const error = captureError(() =>
      parseConfig({ rules: ['*', '!'] }, 'apps/.structure-lint.yaml'),
    );
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain('apps/.structure-lint.yaml: rules[1]');
  });
});
