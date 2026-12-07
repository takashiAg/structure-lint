import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { ManifestError, RootError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';

import { baseManifest, createFixture } from './helpers.js';

test('passes when the working tree matches the manifest', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '# fixture',
      'src/index.js': 'export {};\n',
      'src/util/strings.js': 'export {};\n',
    },
    manifest: baseManifest({ directories: ['configs', 'src', 'src/util'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.scan.source, 'fs');
  assert.equal(result.scan.files, 4);
  assert.equal(result.scan.directories, 3);
  assert.equal(result.declared.directories, 3);
});

test('reports an undeclared directory once at its highest missing ancestor', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'packages/app/src/index.js': '',
    },
    manifest: baseManifest({ directories: ['configs'] }),
  });

  const result = checkLayout({ root });
  const undeclared = result.errors.filter((error) => error.code === 'DIRECTORY_UNDECLARED');

  assert.equal(result.ok, false);
  assert.equal(undeclared.length, 1);
  assert.equal(undeclared[0].path, 'packages');
  assert.match(undeclared[0].message, /not declared/);
});

test('reports undeclared root-level files', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'NOTES.md': '' },
    manifest: baseManifest(),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.errors.map((error) => [error.code, error.path]),
    [['ROOT_FILE_UNDECLARED', 'NOTES.md']],
  );
});

test('allows growth inside an open subtree whose root is declared', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'test/fixtures/a/b/c.json': '{}',
    },
    manifest: baseManifest({
      directories: ['configs', 'test', 'test/fixtures'],
      openSubtrees: ['test/fixtures'],
    }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('still requires the open subtree root itself to be declared', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'test/fixtures/a.json': '{}',
    },
    manifest: baseManifest({
      directories: ['configs', 'test'],
      openSubtrees: ['test/fixtures'],
    }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.errors
      .filter((error) => error.code === 'DIRECTORY_UNDECLARED')
      .map((error) => error.path),
    ['test/fixtures'],
  );
});

test('deny wins over a manifest directory entry', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'secrets/key.txt': 'x' },
    manifest: baseManifest({ directories: ['configs', 'secrets'], deny: ['secrets'] }),
  });

  const result = checkLayout({ root });
  const codes = result.errors.map((error) => error.code);

  assert.equal(result.ok, false);
  assert.ok(codes.includes('DENIED_PATH'));
  assert.ok(codes.includes('DENIED_MANIFEST_ENTRY'));
});

test('deny wins over exclude', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'vendor/lib.js': '' },
    manifest: baseManifest({ deny: ['vendor'], exclude: ['vendor'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.errors.map((error) => error.code),
    ['DENIED_PATH'],
  );
});

test('exclude skips a subtree entirely', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'docs/guide/one.md': '' },
    manifest: baseManifest({ exclude: ['docs'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test('warns about stale directory entries without failing', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest({ directories: ['configs', 'legacy'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(
    result.warnings.map((warning) => [warning.code, warning.path]),
    [['STALE_DIRECTORY', 'legacy']],
  );
  assert.match(result.warnings[0].message, /stale/);
});

test('warns about stale rootFiles entries without failing', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest({ rootFiles: ['README.md', 'REMOVED.md'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(
    result.warnings.map((warning) => [warning.code, warning.path]),
    [['STALE_ROOT_FILE', 'REMOVED.md']],
  );
});

test('reports a directories entry that is actually a file', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', src: 'not a directory' },
    manifest: baseManifest({ directories: ['configs', 'src'], rootFiles: ['README.md', 'src'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'MANIFEST_ENTRY_IS_FILE'));
});

test('reports a rootFiles entry that is actually a directory', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'docs/guide.md': '' },
    manifest: baseManifest({ directories: ['configs', 'docs'], rootFiles: ['README.md', 'docs'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'ROOT_FILE_IS_DIRECTORY'));
});

test('ignores dependency, build and VCS directories at any depth', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'node_modules/pkg/index.js': '',
      'packages/app/node_modules/dep/index.js': '',
      'dist/bundle.js': '',
      'coverage/lcov.info': '',
      '.worktrees/task/src/a.js': '',
      '.git/HEAD': 'ref: refs/heads/main\n',
    },
    manifest: baseManifest(),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.scan.files, 2);
});

test('ignores empty directories', (t) => {
  const root = createFixture(t, {
    dirs: ['scratch', 'packages/empty'],
    manifest: baseManifest(),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test('treats a rename as a new path plus a stale-entry warning', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'new/index.js': '' },
    manifest: baseManifest({ directories: ['configs', 'old'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.errors.map((error) => [error.code, error.path]),
    [['DIRECTORY_UNDECLARED', 'new']],
  );
  assert.deepEqual(
    result.warnings.map((warning) => [warning.code, warning.path]),
    [['STALE_DIRECTORY', 'old']],
  );
});

test('does not warn about stale entries inside an excluded subtree', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest({ directories: ['configs', 'docs/archive'], exclude: ['docs'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(result.warnings, []);
});

test('reports an openSubtrees entry that is a file', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', assets: 'x' },
    manifest: baseManifest({
      rootFiles: ['README.md', 'assets'],
      openSubtrees: ['assets'],
    }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.code === 'OPEN_SUBTREE_IS_FILE'));
});

test('warns when an openSubtrees directory does not exist', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest({ openSubtrees: ['assets'] }),
  });

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.deepEqual(
    result.warnings.map((warning) => [warning.code, warning.path]),
    [['OPEN_SUBTREE_MISSING', 'assets']],
  );
});

test('accepts an inline manifest object', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'src/index.js': '' },
    manifest: null,
  });

  const result = checkLayout({
    root,
    manifest: { directories: ['src'], rootFiles: ['README.md'] },
  });

  assert.equal(result.ok, true);
  assert.equal(result.manifest.path, null);
  assert.equal(result.manifest.name, 'manifest');
});

test('throws RootError for a missing root', (t) => {
  const root = createFixture(t, { manifest: null });

  assert.throws(
    () => checkLayout({ root: path.join(root, 'missing') }),
    (error) => error instanceof RootError && error.code === 'ROOT_NOT_FOUND',
  );
});

test('throws RootError when root is a file', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' }, manifest: null });

  assert.throws(
    () => checkLayout({ root: path.join(root, 'README.md') }),
    (error) => error instanceof RootError && error.code === 'ROOT_NOT_DIRECTORY',
  );
});

test('throws ManifestError for a missing manifest', (t) => {
  const root = createFixture(t, { manifest: null });

  assert.throws(
    () => checkLayout({ root }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_NOT_FOUND',
  );
});

test('throws ManifestError for a manifest outside the root', (t) => {
  const root = createFixture(t, { manifest: null });

  assert.throws(
    () => checkLayout({ root, manifest: '../directories.json' }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_OUTSIDE_ROOT',
  );
});
