import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { ConfigError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';
import { createFixture, rulesYaml } from './helpers.js';

test('a nested config applies to its own subtree', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/web/index.js': '',
    },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['*', '!api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/web'],
  );
  assert.equal(result.configs.length, 2);
});

test('parent rules are inherited and a child rule is evaluated later', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/web/index.js': '',
    },
    config: { rules: ['*', '!apps/'] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['!api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/web'],
  );
});

test('a child config can deny a subdirectory its parent allows', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/web/index.js': '',
    },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('a child config does not affect a sibling subtree', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'other/api/index.js': '',
    },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('a denied parent cannot be re-allowed by a config inside it', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/api/src/index.js': '',
    },
    config: { rules: ['*'] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['!api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps'],
  );
});

test('a child config can re-allow a parent denial of its subtree root', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
    },
    config: { rules: ['*', '!apps/'] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['!api/']),
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('the last matching rule wins across config files', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
    },
    config: { rules: ['apps/api/'] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['!api/']),
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('a child config can deny a path a parent re-allowed', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
    },
    config: { rules: ['!apps/api/'] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('multiple config files in one directory use precedence and warn', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: [] },
    configs: {
      '.structure-lint.json': '{"rules":["apps/"]}\n',
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(
    result.warnings.map((warning) => warning.code),
    ['CONFIG_MULTIPLE_CANDIDATES'],
  );
  assert.match(result.warnings[0].message, /using \.structure-lint\.yaml/);
  assert.match(result.warnings[0].message, /Ignoring: \.structure-lint\.json/);
});

test('yaml/yml take precedence over jsonc/json5/json', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    configs: {
      '.structure-lint.yml': rulesYaml([]),
      '.structure-lint.jsonc': '{"rules":["apps/"]}\n',
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.equal(result.config.name, '.structure-lint.yml');
  assert.equal(result.warnings[0].code, 'CONFIG_MULTIPLE_CANDIDATES');
});

test('a missing config raises CONFIG_NOT_FOUND', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
  });

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_NOT_FOUND',
  );
});

test('configs above --root are not loaded', (t) => {
  const root = createFixture(t, {
    files: { 'sub/apps/api/index.js': '' },
    config: { rules: ['*'] },
    configs: {
      'sub/.structure-lint.yaml': rulesYaml([]),
    },
  });

  const result = checkLayout({ root: path.join(root, 'sub') });

  assert.equal(result.ok, true);
  assert.equal(result.configs.length, 1);
  assert.equal(result.configs[0].dir, '');
});

test('a root config is not required, but its absence is warned about', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/web/index.js': '',
    },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['*', '!api/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/web'],
  );
  assert.ok(result.warnings.some((warning) => warning.code === 'CONFIG_ROOT_MISSING'));
});

test('config files inside ignored directories are not discovered', (t) => {
  const root = createFixture(t, {
    files: {
      'node_modules/pkg/index.js': '',
      'src/index.js': '',
    },
    config: { rules: [] },
    configs: {
      'node_modules/pkg/.structure-lint.yaml': 'rules: [\n',
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('root, child and grandchild configs merge in depth order', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/src/index.js': '',
      'apps/api/lib/index.js': '',
    },
    config: { rules: ['*', '!apps/'] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['!api/']),
      'apps/api/.structure-lint.yaml': rulesYaml(['!src/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api/lib'],
  );
  assert.deepEqual(
    result.configs.map((entry) => entry.name),
    [
      '.structure-lint.yaml',
      'apps/.structure-lint.yaml',
      'apps/api/.structure-lint.yaml',
    ],
  );
});

test('a nested config pattern is relative to the config directory', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/src/domain/index.js': '',
      'apps/src/feature/index.js': '',
    },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['src/domain/']),
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/src/domain'],
  );
});

test('--manifest disables discovery and ignores nested configs', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['api/']),
    },
  });

  const result = checkLayout({ root, manifest: '.structure-lint.yaml' });

  assert.equal(result.ok, true);
  assert.equal(result.configs.length, 1);
});

test('--manifest patterns are relative to the manifest directory', (t) => {
  const root = createFixture(t, {
    files: {
      'configs/src/index.js': '',
      'src/index.js': '',
    },
    configs: {
      'configs/.structure-lint.yaml': rulesYaml(['src/']),
    },
  });

  const result = checkLayout({ root, manifest: 'configs/.structure-lint.yaml' });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['configs/src'],
  );
  assert.equal(result.config.dir, 'configs');
});

test('--manifest outside the root raises CONFIG_OUTSIDE_ROOT', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' } });

  assert.throws(
    () => checkLayout({ root, manifest: '../outside.yaml' }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_OUTSIDE_ROOT',
  );
});

test('--manifest that does not exist raises CONFIG_NOT_FOUND', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' } });

  assert.throws(
    () => checkLayout({ root, manifest: 'missing.yaml' }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_NOT_FOUND',
  );
});

test('an inline config object is accepted', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
  });

  const result = checkLayout({ root, manifest: { rules: [] } });

  assert.equal(result.ok, true);
  assert.equal(result.config.name, 'manifest');
  assert.equal(result.config.path, null);
});

test('an invalid manifest option raises CONFIG_INVALID_OPTION', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' } });

  assert.throws(
    () => checkLayout({ root, manifest: [] }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_INVALID_OPTION',
  );
});

test('discovery loads every supported format in one tree', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/web/index.js': '',
      'tools/cli/index.js': '',
    },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': rulesYaml(['web/']),
      'tools/.structure-lint.json': '{"rules":["cli/"]}\n',
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/web', 'tools/cli'],
  );
});
