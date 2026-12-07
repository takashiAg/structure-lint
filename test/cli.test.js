import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createFixture } from './helpers.js';

describe('CLI', () => {
  const CLI = fileURLToPath(new URL('../bin/structure-lint.js', import.meta.url));
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

  function runCli(args, cwd) {
    return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  }

  it('--help documents rules, discovery and --manifest', () => {
    const result = runCli(['--help'], tmpdir());

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Usage:/);
    expect(result.stdout).toMatch(/--manifest/);
    expect(result.stdout).toMatch(/Rules:/);
    expect(result.stdout).toMatch(/\.structure-lint\.yaml/);
    expect(result.stdout).not.toMatch(/--base/);
  });

  it('--version prints the package version', () => {
    const result = runCli(['--version'], tmpdir());

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(packageJson.version);
    expect(packageJson.version).toBe('0.2.0');
  });

  it('check passes by discovering the root config', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '', 'src/index.js': '' },
      config: { rules: [] },
    });

    const result = runCli(['check'], root);

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Layout check passed/);
    expect(result.stdout).toMatch(/configs: 1/);
    expect(result.stderr).toBe('');
  });

  it('check exits 1 and reports a denied directory', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: ['apps/'] },
    });

    const result = runCli(['check'], root);

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/error: apps: denied by rule "apps\/"/);
    expect(result.stderr).toMatch(/failed with 1 error/);
  });

  it('check --json prints a machine-readable result', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: ['apps/'] },
    });

    const result = runCli(['check', '--json'], root);
    const parsed = JSON.parse(result.stdout);

    expect(result.status).toBe(1);
    expect(parsed.ok).toBe(false);
    expect(parsed.errors[0].code).toBe('DIRECTORY_DENIED');
    expect(parsed.errors[0].path).toBe('apps');
    expect(parsed.configs[0].name).toBe('.structure-lint.yaml');
    expect(parsed.rules.count).toBe(1);
  });

  it('check --quiet prints nothing on success', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      config: { rules: [] },
    });

    const result = runCli(['check', '--quiet'], root);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe('');
  });

  it('a missing config exits 2 with a clear code', (t) => {
    const root = createFixture(t, { files: { 'README.md': '' } });

    const result = runCli(['check'], root);

    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/no structure-lint config found/);
    expect(result.stderr).toMatch(/CONFIG_NOT_FOUND/);
  });

  it('the old schema exits 2 with the migration message', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      configs: {
        '.structure-lint.yaml': 'rootFiles:\n  - README.md\n',
      },
    });

    const result = runCli(['check'], root);

    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/old allow\/deny schema/);
    expect(result.stderr).toMatch(/CONFIG_LEGACY_KEY/);
    expect(result.stderr).toMatch(/rules/);
  });

  it('unknown options and commands exit 2', () => {
    const option = runCli(['check', '--wat'], tmpdir());
    expect(option.status).toBe(2);
    expect(option.stderr).toMatch(/unknown option: --wat/);

    const command = runCli(['verify'], tmpdir());
    expect(command.status).toBe(2);
    expect(command.stderr).toMatch(/unknown command: verify/);
  });

  it('multiple config candidates produce a warning on stderr', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      config: { rules: [] },
      configs: {
        '.structure-lint.json': '{"rules":[]}\n',
      },
    });

    const result = runCli(['check'], root);

    expect(result.status).toBe(0);
    expect(result.stderr).toMatch(/warning: .*multiple config files/);
  });

  it('check accepts --root and --manifest values', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      config: { rules: [] },
    });

    const result = runCli(
      ['check', `--root=${root}`, '--manifest', '.structure-lint.yaml'],
      tmpdir(),
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Layout check passed/);
  });
});
