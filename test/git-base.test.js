import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { GitError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';

import { baseManifest, commitAll, createFixture, writeManifest } from './helpers.js';

test('scans through git when root is a git worktree', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'src/index.js': '' },
    manifest: baseManifest({ directories: ['configs', 'src'] }),
    git: true,
  });
  commitAll(root);

  const result = checkLayout({ root });

  assert.equal(result.ok, true);
  assert.equal(result.scan.source, 'git');
});

test('marks the base as bootstrap when the manifest did not exist there', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'src/index.js': '' },
    manifest: null,
    git: true,
  });
  commitAll(root, 'initial without manifest');
  writeManifest(root, baseManifest({ directories: ['configs', 'src'] }));

  const result = checkLayout({ root, base: 'HEAD' });

  assert.equal(result.ok, true);
  assert.equal(result.base.bootstrap, true);
  assert.equal(result.base.changes, null);
  assert.ok(result.warnings.some((warning) => warning.code === 'BASE_MANIFEST_MISSING'));
});

test('reports allowlist additions and removals relative to base', (t) => {
  const root = createFixture(t, {
    files: {
      'README.md': '',
      'src/index.js': '',
      'legacy/old.js': '',
    },
    manifest: baseManifest({ directories: ['configs', 'legacy', 'src'] }),
    git: true,
  });
  commitAll(root, 'v1');

  rmSync(path.join(root, 'legacy'), { recursive: true, force: true });
  writeManifest(root, baseManifest({ directories: ['configs', 'lib', 'src'] }));

  const result = checkLayout({ root, base: 'HEAD' });

  assert.equal(result.base.bootstrap, false);
  assert.deepEqual(result.base.changes.directories.added, ['lib']);
  assert.deepEqual(result.base.changes.directories.removed, ['legacy']);
  assert.deepEqual(result.base.changes.rootFiles, { added: [], removed: [] });
});

test('adds a since hint to stale entries that existed at base', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'legacy/old.js': '' },
    manifest: baseManifest({ directories: ['configs', 'legacy'] }),
    git: true,
  });
  commitAll(root, 'v1');

  rmSync(path.join(root, 'legacy'), { recursive: true, force: true });

  const result = checkLayout({ root, base: 'HEAD' });

  assert.equal(result.ok, true);
  const stale = result.warnings.find((warning) => warning.code === 'STALE_DIRECTORY');
  assert.equal(stale.path, 'legacy');
  assert.equal(stale.since, 'HEAD');
  assert.match(stale.message, /rename/);
});

test('throws GitError when an explicit base ref cannot be resolved', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest(),
    git: true,
  });
  commitAll(root);

  assert.throws(
    () => checkLayout({ root, base: 'does-not-exist' }),
    (error) => error instanceof GitError && error.code === 'BASE_NOT_FOUND',
  );
});

test('throws GitError when base is requested outside a git worktree', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest(),
  });

  assert.throws(
    () => checkLayout({ root, base: 'HEAD' }),
    (error) => error instanceof GitError && error.code === 'BASE_NOT_GIT_REPOSITORY',
  );
});
