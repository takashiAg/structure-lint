import assert from 'node:assert/strict';
import test from 'node:test';

import { ConfigError } from '../src/errors.js';
import { parseRule } from '../src/rules.js';
import { parseConfig } from '../src/schema.js';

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

test('parseConfig accepts a rules list and keeps order', () => {
  const config = parseConfig({ rules: ['*', '!apps/', '!apps/api/'] });

  assert.deepEqual(
    config.rules.map((rule) => rule.raw),
    ['*', '!apps/', '!apps/api/'],
  );
  assert.equal(config.rules[0].negated, false);
  assert.equal(config.rules[1].negated, true);
});

test('parseConfig defaults to an empty rules list', () => {
  assert.deepEqual(parseConfig({}).rules, []);
});

test('parseConfig rejects a non-object top level', () => {
  for (const value of [null, [], 'rules', 42, true]) {
    assert.throws(
      () => parseConfig(value),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID',
      `expected ${JSON.stringify(value)} to be rejected`,
    );
  }
});

test('parseConfig rejects a rules value that is not an array', () => {
  for (const value of ['*', 42, {}, false]) {
    assert.throws(
      () => parseConfig({ rules: value }),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID',
    );
  }
});

test('parseConfig rejects non-string rules', () => {
  for (const value of [1, null, true, [], { pattern: '*' }]) {
    assert.throws(
      () => parseConfig({ rules: [value] }),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_VALUE',
    );
  }
});

test('parseConfig rejects unknown keys', () => {
  assert.throws(
    () => parseConfig({ rules: [], allow: ['apps'] }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_UNKNOWN_KEY',
  );
});

test('parseConfig rejects every key from the old allow/deny schema', () => {
  for (const key of LEGACY_KEYS) {
    assert.throws(
      () => parseConfig({ [key]: [] }),
      (error) =>
        error instanceof ConfigError &&
        error.code === 'CONFIG_LEGACY_KEY' &&
        error.message.includes(`"${key}"`) &&
        error.message.includes('rules'),
      `expected ${key} to raise a migration error`,
    );
  }
});

test('parseConfig names every old key when several are present', () => {
  assert.throws(
    () => parseConfig({ allowDirectories: [], deny: [] }),
    (error) =>
      error instanceof ConfigError &&
      error.code === 'CONFIG_LEGACY_KEY' &&
      error.message.includes('allowDirectories') &&
      error.message.includes('deny') &&
      error.message.includes('README.md'),
  );
});

test('parseConfig rejects object entries from the old schema', () => {
  assert.throws(
    () => parseConfig({ rules: [{ path: 'apps', summary: 'applications' }] }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_VALUE',
  );
});

test('parseRule accepts the supported pattern forms', () => {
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
    assert.equal(rule.raw, value);
    assert.equal(typeof rule.regex.test, 'function');
  }
});

test('parseRule records negation, anchoring and directory-only flags', () => {
  const negated = parseRule('!apps/', 'test');
  assert.equal(negated.negated, true);
  assert.equal(negated.pattern, 'apps');
  assert.equal(negated.directoryOnly, true);
  assert.equal(negated.anchored, false);

  const anchored = parseRule('/apps/', 'test');
  assert.equal(anchored.anchored, true);
  assert.equal(anchored.directoryOnly, true);

  const nested = parseRule('apps/api', 'test');
  assert.equal(nested.anchored, true);
  assert.equal(nested.directoryOnly, false);
});

test('parseRule rejects empty and malformed negation', () => {
  for (const value of ['', '!', '!!foo']) {
    assert.throws(
      () => parseRule(value, 'test'),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_PATTERN',
      `expected ${JSON.stringify(value)} to be rejected`,
    );
  }
});

test('parseRule rejects paths that escape the config directory', () => {
  for (const value of ['../foo', 'foo/../bar', './foo', '.', 'foo/.', '/', '//foo']) {
    assert.throws(
      () => parseRule(value, 'test'),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_PATTERN',
      `expected ${JSON.stringify(value)} to be rejected`,
    );
  }
});

test('parseRule rejects backslashes and Windows absolute paths', () => {
  for (const value of ['foo\\bar', 'C:/foo', 'C:\\foo']) {
    assert.throws(
      () => parseRule(value, 'test'),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_PATTERN',
      `expected ${JSON.stringify(value)} to be rejected`,
    );
  }
});

test('parseRule rejects empty path segments', () => {
  for (const value of ['foo//bar', 'foo///bar']) {
    assert.throws(
      () => parseRule(value, 'test'),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_PATTERN',
    );
  }
});

test('parseRule rejects unsupported glob syntax', () => {
  for (const value of ['?', 'foo?', '[abc]', 'foo[0]', '{a,b}', 'foo***']) {
    assert.throws(
      () => parseRule(value, 'test'),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_UNSUPPORTED_PATTERN',
      `expected ${JSON.stringify(value)} to be rejected as unsupported glob`,
    );
  }
});

test('parseRule rejects leading and trailing whitespace', () => {
  for (const value of [' foo', 'foo ', ' foo ']) {
    assert.throws(
      () => parseRule(value, 'test'),
      (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_PATTERN',
    );
  }
});

test('parseConfig reports the failing rule index', () => {
  assert.throws(
    () => parseConfig({ rules: ['*', '!'] }, 'apps/.structure-lint.yaml'),
    (error) =>
      error instanceof ConfigError &&
      error.message.includes('apps/.structure-lint.yaml: rules[1]'),
  );
});
