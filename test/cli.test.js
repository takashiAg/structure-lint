import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createFixture } from './helpers.js';

const CLI = fileURLToPath(new URL('../bin/structure-lint.js', import.meta.url));
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function runCli(args, cwd) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
}

test('--help documents rules, discovery and --manifest', () => {
  const result = runCli(['--help'], tmpdir());

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--manifest/);
  assert.match(result.stdout, /Rules:/);
  assert.match(result.stdout, /\.structure-lint\.yaml/);
  assert.doesNotMatch(result.stdout, /--base/);
});

test('--version prints the package version', () => {
  const result = runCli(['--version'], tmpdir());

  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), packageJson.version);
  assert.equal(packageJson.version, '0.2.0');
});

test('check passes by discovering the root config', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '', 'src/index.js': '' },
    config: { rules: [] },
  });

  const result = runCli(['check'], root);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Layout check passed/);
  assert.match(result.stdout, /configs: 1/);
  assert.equal(result.stderr, '');
});

test('check exits 1 and reports a denied directory', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: ['apps/'] },
  });

  const result = runCli(['check'], root);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /error: apps: denied by rule "apps\/"/);
  assert.match(result.stderr, /failed with 1 error/);
});

test('check --json prints a machine-readable result', (t) => {
  const root = createFixture(t, {
    files: { 'apps/api/index.js': '' },
    config: { rules: ['apps/'] },
  });

  const result = runCli(['check', '--json'], root);
  const parsed = JSON.parse(result.stdout);

  assert.equal(result.status, 1);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.errors[0].code, 'DIRECTORY_DENIED');
  assert.equal(parsed.errors[0].path, 'apps');
  assert.equal(parsed.configs[0].name, '.structure-lint.yaml');
  assert.equal(parsed.rules.count, 1);
});

test('check --quiet prints nothing on success', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    config: { rules: [] },
  });

  const result = runCli(['check', '--quiet'], root);

  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('a missing config exits 2 with a clear code', (t) => {
  const root = createFixture(t, { files: { 'README.md': '' } });

  const result = runCli(['check'], root);

  assert.equal(result.status, 2);
  assert.match(result.stderr, /no structure-lint config found/);
  assert.match(result.stderr, /CONFIG_NOT_FOUND/);
});

test('the old schema exits 2 with the migration message', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    configs: {
      '.structure-lint.yaml': 'rootFiles:\n  - README.md\n',
    },
  });

  const result = runCli(['check'], root);

  assert.equal(result.status, 2);
  assert.match(result.stderr, /old allow\/deny schema/);
  assert.match(result.stderr, /CONFIG_LEGACY_KEY/);
  assert.match(result.stderr, /rules/);
});

test('unknown options and commands exit 2', () => {
  const option = runCli(['check', '--wat'], tmpdir());
  assert.equal(option.status, 2);
  assert.match(option.stderr, /unknown option: --wat/);

  const command = runCli(['verify'], tmpdir());
  assert.equal(command.status, 2);
  assert.match(command.stderr, /unknown command: verify/);
});

test('multiple config candidates produce a warning on stderr', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    config: { rules: [] },
    configs: {
      '.structure-lint.json': '{"rules":[]}\n',
    },
  });

  const result = runCli(['check'], root);

  assert.equal(result.status, 0);
  assert.match(result.stderr, /warning: .*multiple config files/);
});

test('check accepts --root and --manifest values', (t) => {
  const root = createFixture(t, {
    files: { 'README.md': '' },
    config: { rules: [] },
  });

  const result = runCli(
    ['check', `--root=${root}`, '--manifest', '.structure-lint.yaml'],
    tmpdir(),
  );

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Layout check passed/);
});
