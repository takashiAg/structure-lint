import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ManifestError } from '../src/errors.js';
import { loadManifest, parseManifest } from '../src/manifest.js';

import { createFixture } from './helpers.js';

test('parseManifest normalizes paths and keeps directory metadata', () => {
  const manifest = parseManifest({
    directories: ['./src/', { path: 'test/', summary: 'Tests', dependsOn: ['src'] }],
    rootFiles: ['./README.md'],
    deny: [],
    openSubtrees: [],
    exclude: [],
  });

  assert.deepEqual([...manifest.directories.keys()], ['src', 'test']);
  assert.deepEqual(manifest.directories.get('test'), {
    path: 'test',
    summary: 'Tests',
    dependsOn: ['src'],
  });
  assert.deepEqual([...manifest.rootFiles], ['README.md']);
});

test('parseManifest defaults optional lists to empty arrays', () => {
  const manifest = parseManifest({
    directories: ['src'],
    rootFiles: ['README.md'],
  });

  assert.deepEqual(manifest.deny, []);
  assert.deepEqual(manifest.openSubtrees, []);
  assert.deepEqual(manifest.exclude, []);
});

test('parseManifest rejects unknown top-level keys', () => {
  assert.throws(
    () =>
      parseManifest({
        directories: [],
        rootFiles: [],
        allowed: [],
      }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_UNKNOWN_KEY',
  );
});

test('parseManifest requires directories and rootFiles arrays', () => {
  assert.throws(
    () => parseManifest({ directories: [] }),
    (error) => error instanceof ManifestError && /rootFiles/.test(error.message),
  );
  assert.throws(
    () => parseManifest({ directories: 'src', rootFiles: [] }),
    (error) => error instanceof ManifestError && /directories/.test(error.message),
  );
});

test('parseManifest rejects duplicate entries', () => {
  assert.throws(
    () => parseManifest({ directories: ['src', './src'], rootFiles: [] }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_DUPLICATE_ENTRY',
  );
  assert.throws(
    () => parseManifest({ directories: [], rootFiles: ['README.md', 'README.md'] }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_DUPLICATE_ENTRY',
  );
});

test('parseManifest rejects paths that are not repository-relative', () => {
  for (const value of ['../outside', '/absolute', 'nested\\windows', 'a/../b', '.', '', 'a//b']) {
    assert.throws(
      () => parseManifest({ directories: [value], rootFiles: [] }),
      (error) => error instanceof ManifestError && error.code === 'MANIFEST_INVALID_PATH',
      `expected ${JSON.stringify(value)} to be rejected`,
    );
  }
});

test('parseManifest requires rootFiles entries to be direct children', () => {
  assert.throws(
    () => parseManifest({ directories: [], rootFiles: ['configs/README.md'] }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_INVALID_PATH',
  );
});

test('parseManifest validates dependsOn and directory entry keys', () => {
  assert.throws(
    () =>
      parseManifest({
        directories: [{ path: 'src', dependsOn: [1] }],
        rootFiles: [],
      }),
    (error) => error instanceof ManifestError && /dependsOn\[0\]/.test(error.message),
  );
  assert.throws(
    () =>
      parseManifest({
        directories: [{ path: 'src', note: 'typo' }],
        rootFiles: [],
      }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_UNKNOWN_KEY',
  );
});

test('loadManifest reads a manifest relative to the root', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: { directories: ['configs'], rootFiles: ['README.md'] },
  });

  const loaded = loadManifest('configs/directories.json', { root });

  assert.equal(loaded.manifestName, 'configs/directories.json');
  assert.equal(loaded.manifestPath, path.join(root, 'configs/directories.json'));
  assert.deepEqual([...loaded.manifest.directories.keys()], ['configs']);
});

test('loadManifest accepts an inline manifest object', (t) => {
  const root = createFixture(t, { files: { 'src/index.js': '' } });

  const loaded = loadManifest({ directories: ['src'], rootFiles: [] }, { root });

  assert.equal(loaded.manifestPath, null);
  assert.equal(loaded.manifestName, 'manifest');
  assert.deepEqual([...loaded.manifest.directories.keys()], ['src']);
});

test('loadManifest throws MANIFEST_NOT_FOUND for a missing file', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' }, manifest: null });

  assert.throws(
    () => loadManifest('configs/directories.json', { root }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_NOT_FOUND',
  );
});

test('loadManifest throws MANIFEST_INVALID_JSON for broken JSON', (t) => {
  const root = createFixture(t, { dirs: ['configs'], manifest: null });
  writeFileSync(path.join(root, 'configs/directories.json'), '{ nope');

  assert.throws(
    () => loadManifest('configs/directories.json', { root }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_INVALID_JSON',
  );
});

test('loadManifest rejects manifests outside the root', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' }, manifest: null });

  assert.throws(
    () => loadManifest('../directories.json', { root }),
    (error) => error instanceof ManifestError && error.code === 'MANIFEST_OUTSIDE_ROOT',
  );
});
