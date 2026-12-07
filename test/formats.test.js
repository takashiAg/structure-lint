import assert from 'node:assert/strict';
import test from 'node:test';

import { ConfigError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';

import { createFixture } from './helpers.js';

/**
 * @param {import('node:test').TestContext} t
 * @param {string} configFile
 * @param {string} content
 */
function fixtureWithConfig(t, configFile, content) {
  return createFixture(t, {
    files: {
      'README.md': '',
      'apps/api/index.js': '',
      'apps/web/index.js': '',
    },
    configs: { [configFile]: content },
  });
}

/**
 * @param {string} root
 * @returns {string[]}
 */
function deniedPaths(root) {
  return checkLayout({ root }).errors.map((error) => error.path);
}

test('.structure-lint.yaml is discovered and parsed', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.yaml', 'rules:\n  - "apps/web/"\n');

  assert.deepEqual(deniedPaths(root), ['apps/web']);
});

test('.structure-lint.yml is discovered and parsed', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.yml', 'rules:\n  - "apps/web/"\n');

  assert.deepEqual(deniedPaths(root), ['apps/web']);
});

test('.structure-lint.jsonc supports comments and trailing commas', (t) => {
  const root = fixtureWithConfig(
    t,
    '.structure-lint.jsonc',
    `{
  // deny the web app
  "rules": [
    "apps/web/",
  ],
}
`,
  );

  assert.deepEqual(deniedPaths(root), ['apps/web']);
});

test('.structure-lint.json5 supports unquoted keys and trailing commas', (t) => {
  const root = fixtureWithConfig(
    t,
    '.structure-lint.json5',
    `{
  rules: ['apps/web/',],
}
`,
  );

  assert.deepEqual(deniedPaths(root), ['apps/web']);
});

test('.structure-lint.json is discovered and parsed', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.json', '{"rules":["apps/web/"]}\n');

  assert.deepEqual(deniedPaths(root), ['apps/web']);
});

test('.json is strict: comments are rejected', (t) => {
  const root = fixtureWithConfig(
    t,
    '.structure-lint.json',
    `{
  // comments are not JSON
  "rules": ["apps/web/"]
}
`,
  );

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_JSON',
  );
});

test('.json is strict: trailing commas are rejected', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.json', '{"rules":["apps/web/",]}\n');

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_JSON',
  );
});

test('malformed YAML raises CONFIG_INVALID_YAML', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.yaml', 'rules: [\n');

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_YAML',
  );
});

test('malformed JSONC raises CONFIG_INVALID_JSONC', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.jsonc', '{ "rules": [ }\n');

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_JSONC',
  );
});

test('malformed JSON5 raises CONFIG_INVALID_JSON5', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.json5', '{ rules: [ }\n');

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_JSON5',
  );
});

test('malformed JSON raises CONFIG_INVALID_JSON', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.json', '{ "rules": ["apps/web/"]\n');

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_JSON',
  );
});

test('an empty config file raises CONFIG_INVALID', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.yaml', '');

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID',
  );
});

test('--manifest rejects an unsupported extension', (t) => {
  const root = fixtureWithConfig(t, '.structure-lint.toml', 'rules = []\n');

  assert.throws(
    () => checkLayout({ root, manifest: '.structure-lint.toml' }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_UNSUPPORTED_FORMAT',
  );
});
