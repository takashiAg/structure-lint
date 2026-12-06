import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { baseManifest, createFixture } from './helpers.js';

const CLI = fileURLToPath(new URL('../bin/structure-lint.js', import.meta.url));
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function runCli(args, cwd) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
}

test('--help prints usage and exits 0', () => {
  const result = runCli(['--help'], tmpdir());

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--manifest/);
  assert.match(result.stdout, /structure-lint check/);
});

test('--version prints the package version', () => {
  const result = runCli(['--version'], tmpdir());

  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), packageJson.version);
});

test('check passes by default using configs/directories.json', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'src/index.js': '' },
    manifest: baseManifest({ directories: ['configs', 'src'] }),
  });

  const result = runCli(['check'], root);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Layout check passed/);
  assert.equal(result.stderr, '');
});

test('check accepts --root and --manifest values', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'src/index.js': '' },
    manifest: baseManifest({ directories: ['configs', 'src'] }),
  });

  const result = runCli(
    ['check', `--root=${root}`, '--manifest', 'configs/directories.json'],
    tmpdir(),
  );

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Layout check passed/);
});

test('check exits 1 and reports the offending path', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'packages/app/src/index.js': '' },
    manifest: baseManifest(),
  });

  const result = runCli(['check'], root);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /error: packages: directory is not declared/);
  assert.match(result.stderr, /failed with 1 error/);
});

test('check --json prints a machine-readable result', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'packages/app/src/index.js': '' },
    manifest: baseManifest(),
  });

  const result = runCli(['check', '--json'], root);
  const parsed = JSON.parse(result.stdout);

  assert.equal(result.status, 1);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.errors[0].code, 'DIRECTORY_UNDECLARED');
  assert.equal(parsed.errors[0].path, 'packages');
});

test('check --quiet prints nothing on success', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    manifest: baseManifest(),
  });

  const result = runCli(['check', '--quiet'], root);

  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('missing manifest exits 2 with a clear message', (t) => {
  const root = createFixture(t, { manifest: null });

  const result = runCli(['check'], root);

  assert.equal(result.status, 2);
  assert.match(result.stderr, /manifest not found/);
  assert.match(result.stderr, /MANIFEST_NOT_FOUND/);
});

test('unknown options and commands exit 2', () => {
  const option = runCli(['check', '--wat'], tmpdir());
  assert.equal(option.status, 2);
  assert.match(option.stderr, /unknown option: --wat/);

  const command = runCli(['verify'], tmpdir());
  assert.equal(command.status, 2);
  assert.match(command.stderr, /unknown command: verify/);
});
