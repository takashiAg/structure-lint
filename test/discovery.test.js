import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';

import { captureError, createFixture, rulesYaml } from './helpers.js';

describe('config discovery', () => {
  it('a nested config applies to its own subtree', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/web']);
    expect(result.configs.length).toBe(2);
  });

  it('parent rules are inherited and a child rule is evaluated later', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/web']);
  });

  it('a child config can deny a subdirectory its parent allows', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('a child config does not affect a sibling subtree', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('a denied parent cannot be re-allowed by a config inside it', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps']);
  });

  it('a child config can re-allow a parent denial of its subtree root', (t) => {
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

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('the last matching rule wins across config files', (t) => {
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

    expect(result.ok).toBe(true);
  });

  it('a child config can deny a path a parent re-allowed', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('multiple config files in one directory use precedence and warn', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: [] },
      configs: {
        '.structure-lint.json': '{"rules":["apps/"]}\n',
      },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
    expect(result.warnings.map((warning) => warning.code)).toEqual(['CONFIG_MULTIPLE_CANDIDATES']);
    expect(result.warnings[0].message).toMatch(/using \.structure-lint\.yaml/);
    expect(result.warnings[0].message).toMatch(/Ignoring: \.structure-lint\.json/);
  });

  it('yaml/yml take precedence over jsonc/json5/json', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      configs: {
        '.structure-lint.yml': rulesYaml([]),
        '.structure-lint.jsonc': '{"rules":["apps/"]}\n',
      },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
    expect(result.config.name).toBe('.structure-lint.yml');
    expect(result.warnings[0].code).toBe('CONFIG_MULTIPLE_CANDIDATES');
  });

  it('a missing config raises CONFIG_NOT_FOUND', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
    });

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_NOT_FOUND');
  });

  it('configs above --root are not loaded', (t) => {
    const root = createFixture(t, {
      files: { 'sub/apps/api/index.js': '' },
      config: { rules: ['*'] },
      configs: {
        'sub/.structure-lint.yaml': rulesYaml([]),
      },
    });

    const result = checkLayout({ root: path.join(root, 'sub') });

    expect(result.ok).toBe(true);
    expect(result.configs.length).toBe(1);
    expect(result.configs[0].dir).toBe('');
  });

  it('a root config is not required, but its absence is warned about', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/web']);
    expect(result.warnings.some((warning) => warning.code === 'CONFIG_ROOT_MISSING')).toBeTruthy();
  });

  it('config files inside ignored directories are not discovered', (t) => {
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

    expect(result.ok).toBe(true);
  });

  it('root, child and grandchild configs merge in depth order', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api/lib']);
    expect(result.configs.map((entry) => entry.name)).toEqual([
      '.structure-lint.yaml',
      'apps/.structure-lint.yaml',
      'apps/api/.structure-lint.yaml',
    ]);
  });

  it('a nested config pattern is relative to the config directory', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/src/domain']);
  });

  it('--manifest disables discovery and ignores nested configs', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: [] },
      configs: {
        'apps/.structure-lint.yaml': rulesYaml(['api/']),
      },
    });

    const result = checkLayout({ root, manifest: '.structure-lint.yaml' });

    expect(result.ok).toBe(true);
    expect(result.configs.length).toBe(1);
  });

  it('--manifest patterns are relative to the manifest directory', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['configs/src']);
    expect(result.config.dir).toBe('configs');
  });

  it('--manifest outside the root raises CONFIG_OUTSIDE_ROOT', (t) => {
    const root = createFixture(t, { files: { 'README.md': '' } });

    const error = captureError(() => checkLayout({ root, manifest: '../outside.yaml' }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_OUTSIDE_ROOT');
  });

  it('--manifest that does not exist raises CONFIG_NOT_FOUND', (t) => {
    const root = createFixture(t, { files: { 'README.md': '' } });

    const error = captureError(() => checkLayout({ root, manifest: 'missing.yaml' }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_NOT_FOUND');
  });

  it('an inline config object is accepted', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
    });

    const result = checkLayout({ root, manifest: { rules: [] } });

    expect(result.ok).toBe(true);
    expect(result.config.name).toBe('manifest');
    expect(result.config.path).toBe(null);
  });

  it('an invalid manifest option raises CONFIG_INVALID_OPTION', (t) => {
    const root = createFixture(t, { files: { 'README.md': '' } });

    const error = captureError(() => checkLayout({ root, manifest: [] }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_OPTION');
  });

  it('discovery loads every supported format in one tree', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/web', 'tools/cli']);
  });
});
