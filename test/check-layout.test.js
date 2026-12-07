import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { ConfigError, RootError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';

import { createFixture } from './helpers.js';

test('the default is allow: an empty rule list accepts any layout', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'apps/api/src/index.js': '',
      'packages/anything/nested/file.js': '',
    },
    config: { rules: [] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('a deny rule reports the offending directory once', (t) => {
  const root = createFixture(t, {
    files: { 'apps/web/src/index.js': '' },
    config: { rules: ['apps/web/'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.errors.map((error) => [error.code, error.path]),
    [['DIRECTORY_DENIED', 'apps/web']],
  );
  assert.equal(result.errors[0].rule, 'apps/web/');
  assert.equal(result.errors[0].config, '.structure-lint.yaml');
  assert.match(result.errors[0].message, /Add a later "!apps\/web\/"/);
});

test('an allowlist built from "*" and "!" accepts listed directories', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/src/index.js': '',
      'scripts/build.mjs': '',
    },
    config: {
      rules: ['*', '!apps/', '!apps/api/', '!apps/api/src/', '!scripts/'],
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('a new directory under an allowlist is denied at its highest ancestor', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/src/index.js': '',
      'apps/web/src/index.js': '',
    },
    config: {
      rules: ['*', '!apps/', '!apps/api/', '!apps/api/src/'],
    },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/web'],
  );
});

test('"apps/**" allows arbitrary descendants once apps is allowed', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/src/domain/entities/user.ts': '',
    },
    config: { rules: ['*', '!apps/', '!apps/**'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('"*" inside an anchored pattern does not cross a slash', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/src/index.js': '' },
    config: { rules: ['apps/*'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('a trailing slash denies a directory and its descendants', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/src/index.js': '' },
    config: { rules: ['apps/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps'],
  );
});

test('deeper rules can deny a path that was previously re-allowed', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: ['!apps/api/', 'apps/api/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('a later "!" rule re-allows a denied directory', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: ['apps/**', '!apps/api/'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('denying a parent suppresses its descendants', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/src/index.js': '',
      'apps/api/src/domain/user.js': '',
    },
    config: { rules: ['apps/api/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('independent denied roots are each reported', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'tools/cli/index.js': '',
    },
    config: { rules: ['apps/', 'tools/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps', 'tools'],
  );
});

test('files are not checked: a root-only file layout always passes', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'package.json': '',
      LICENSE: '',
    },
    config: { rules: ['*'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.equal(result.scan.directories, 0);
});

test('empty directories are ignored', (t) => {
  const root = createFixture(t, {
    dirs: ['empty', 'apps/also-empty'],
    files: { 'README.md': '' },
    config: { rules: ['empty/', 'apps/'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('dependency, build and VCS directories are ignored at any depth', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'node_modules/pkg/index.js': '',
      'apps/api/node_modules/dep/index.js': '',
      'dist/bundle.js': '',
      'coverage/lcov.info': '',
      '.worktrees/task/src/a.js': '',
      '.git/HEAD': 'ref: refs/heads/main\n',
    },
    config: { rules: ['*'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('scan counts exclude ignored directories', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'src/index.js': '',
      'src/util/strings.js': '',
      'node_modules/pkg/index.js': '',
    },
    config: { rules: [] },
  });

  const result = checkLayout({ root });

  assert.equal(result.scan.source, 'fs');
  assert.equal(result.scan.files, 4);
  assert.equal(result.scan.directories, 2);
});

test('the result exposes config metadata and rule counts', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    config: { rules: ['*', '!src/'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.config.name, '.structure-lint.yaml');
  assert.equal(result.config.path, path.join(root, '.structure-lint.yaml'));
  assert.deepEqual(result.configs, [
    {
      name: '.structure-lint.yaml',
      dir: '',
      format: 'yaml',
      rules: 2,
    },
  ]);
  assert.deepEqual(result.rules, { count: 2 });
});

test('"**/generated" denies a directory name at any depth', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/generated/index.js': '',
      'apps/api/src/generated/index.js': '',
      'src/index.js': '',
    },
    config: { rules: ['**/generated/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api/src/generated', 'apps/generated'],
  );
});

test('"apps/**" denies descendants but not apps itself', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: ['apps/**'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps/api'],
  );
});

test('"*" then "!**" allows everything again', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/src/index.js': '', 'tools/cli/index.js': '' },
    config: { rules: ['*', '!**'] },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('a leading slash anchors a rule to the config root', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'vendor/apps/api/index.js': '',
    },
    config: { rules: ['/apps/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['apps'],
  );
});

test('a rule may deny everything and explicitly re-allow by subtree', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/src/domain/entities/user.ts': '',
      'apps/api/src/domain/security/policy.ts': '',
    },
    config: {
      rules: [
        '*',
        '!apps/',
        '!apps/api/',
        '!apps/api/src/',
        '!apps/api/src/domain/',
        '!apps/api/src/domain/entities/',
        '!apps/api/src/domain/security/',
      ],
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('throws RootError for a missing root', (t) => {
  const root = createFixture(t, { config: { rules: [] } });

  assert.throws(
    () => checkLayout({ root: path.join(root, 'missing') }),
    (error) => error instanceof RootError && error.code === 'ROOT_NOT_FOUND',
  );
});

test('throws RootError when root is a file', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    config: { rules: [] },
  });

  assert.throws(
    () => checkLayout({ root: path.join(root, 'README.md') }),
    (error) => error instanceof RootError && error.code === 'ROOT_NOT_DIRECTORY',
  );
});

test('throws ConfigError for the old allow/deny schema', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    configs: {
      '.structure-lint.yaml': 'allowDirectories:\n  - apps\n',
    },
  });

  assert.throws(
    () => checkLayout({ root }),
    (error) =>
      error instanceof ConfigError &&
      error.code === 'CONFIG_LEGACY_KEY' &&
      error.message.includes('allowDirectories') &&
      error.message.includes('rules'),
  );
});

test('throws ConfigError for an unknown key', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    configs: {
      '.structure-lint.yaml': 'rules: []\nallow: []\n',
    },
  });

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ConfigError && error.code === 'CONFIG_UNKNOWN_KEY',
  );
});

test('a nested config file itself is never checked as a file', (t) => {
  const root = createFixture(t, {
    files: {
      'apps/api/index.js': '',
      'apps/api/package.json': '',
    },
    config: { rules: [] },
    configs: {
      'apps/.structure-lint.yaml': 'rules: []\n',
    },
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
});

test('directory names with dots are matched literally', (t) => {
  const root = createFixture(t, {
    files: {
      'release/v1.0/index.js': '',
      'release/v1x0/index.js': '',
    },
    config: { rules: ['release/v1.0/'] },
  });

  const result = checkLayout({ root });

  assert.deepEqual(
    result.errors.map((error) => error.path),
    ['release/v1.0'],
  );
});
