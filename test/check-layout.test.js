import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { ConfigError, RootError } from '../src/errors.js';
import { checkLayout, loadConfig } from '../src/index.js';

import { captureError, createFixture } from './helpers.js';

describe('checkLayout (integration)', () => {
  it('the default is allow: an empty rule list accepts any layout', (t) => {
    const root = createFixture(t, {
      files: {
        'README.md': '',
        'apps/api/src/index.js': '',
        'packages/anything/nested/file.js': '',
      },
      config: { rules: [] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('returns documentation metadata from loadConfig and checkLayout', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/src/index.js': '' },
      config: {
        rules: ['*', '!apps/', '!apps/api/', '!apps/api/src/'],
        metadata: {
          apps: { summary: 'Applications' },
          'apps/api': { summary: 'API', dependsOn: ['packages/contracts'] },
        },
      },
    });

    expect(loadConfig({ root }).metadata).toEqual([
      { path: 'apps', summary: 'Applications', dependsOn: [], config: '.structure-lint.yaml' },
      {
        path: 'apps/api',
        summary: 'API',
        dependsOn: ['packages/contracts'],
        config: '.structure-lint.yaml',
      },
    ]);
    expect(checkLayout({ root }).metadata).toHaveLength(2);
  });

  it('a deny rule reports the offending directory once', (t) => {
    const root = createFixture(t, {
      files: { 'apps/web/src/index.js': '' },
      config: { rules: ['apps/web/'] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => [error.code, error.path])).toEqual([
      ['DIRECTORY_DENIED', 'apps/web'],
    ]);
    expect(result.errors[0].rule).toBe('apps/web/');
    expect(result.errors[0].config).toBe('.structure-lint.yaml');
    expect(result.errors[0].message).toMatch(/Add a later "!apps\/web\/"/);
  });

  it('an allowlist built from "*" and "!" accepts listed directories', (t) => {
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

    expect(result.ok).toBe(true);
  });

  it('a new directory under an allowlist is denied at its highest ancestor', (t) => {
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

    expect(result.errors.map((error) => error.path)).toEqual(['apps/web']);
  });

  it('"apps/**" allows arbitrary descendants once apps is allowed', (t) => {
    const root = createFixture(t, {
      files: {
        'apps/api/src/domain/entities/user.ts': '',
      },
      config: { rules: ['*', '!apps/', '!apps/**'] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
  });

  it('"*" inside an anchored pattern does not cross a slash', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/src/index.js': '' },
      config: { rules: ['apps/*'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('a trailing slash denies a directory and its descendants', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/src/index.js': '' },
      config: { rules: ['apps/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps']);
  });

  it('deeper rules can deny a path that was previously re-allowed', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: ['!apps/api/', 'apps/api/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('a later "!" rule re-allows a denied directory', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: ['apps/**', '!apps/api/'] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
  });

  it('denying a parent suppresses its descendants', (t) => {
    const root = createFixture(t, {
      files: {
        'apps/api/src/index.js': '',
        'apps/api/src/domain/user.js': '',
      },
      config: { rules: ['apps/api/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('independent denied roots are each reported', (t) => {
    const root = createFixture(t, {
      files: {
        'apps/api/index.js': '',
        'tools/cli/index.js': '',
      },
      config: { rules: ['apps/', 'tools/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps', 'tools']);
  });

  it('files are not checked: a root-only file layout always passes', (t) => {
    const root = createFixture(t, {
      files: {
        'README.md': '',
        'package.json': '',
        LICENSE: '',
      },
      config: { rules: ['*'] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
    expect(result.scan.directories).toBe(0);
  });

  it('empty directories are ignored', (t) => {
    const root = createFixture(t, {
      dirs: ['empty', 'apps/also-empty'],
      files: { 'README.md': '' },
      config: { rules: ['empty/', 'apps/'] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
  });

  it('dependency, build and VCS directories are ignored at any depth', (t) => {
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

    expect(result.ok).toBe(true);
  });

  it('scan counts exclude ignored directories', (t) => {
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

    expect(result.scan.source).toBe('fs');
    expect(result.scan.files).toBe(4);
    expect(result.scan.directories).toBe(2);
  });

  it('the result exposes config metadata and rule counts', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      config: { rules: ['*', '!src/'] },
    });

    const result = checkLayout({ root });

    expect(result.config.name).toBe('.structure-lint.yaml');
    expect(result.config.path).toBe(path.join(root, '.structure-lint.yaml'));
    expect(result.configs).toEqual([
      { name: '.structure-lint.yaml', dir: '', format: 'yaml', rules: 2 },
    ]);
    expect(result.rules).toEqual({ count: 2 });
  });

  it('"**/generated" denies a directory name at any depth', (t) => {
    const root = createFixture(t, {
      files: {
        'apps/generated/index.js': '',
        'apps/api/src/generated/index.js': '',
        'src/index.js': '',
      },
      config: { rules: ['**/generated/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual([
      'apps/api/src/generated',
      'apps/generated',
    ]);
  });

  it('"apps/**" denies descendants but not apps itself', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/index.js': '' },
      config: { rules: ['apps/**'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps/api']);
  });

  it('"*" then "!**" allows everything again', (t) => {
    const root = createFixture(t, {
      files: { 'apps/api/src/index.js': '', 'tools/cli/index.js': '' },
      config: { rules: ['*', '!**'] },
    });

    const result = checkLayout({ root });

    expect(result.ok).toBe(true);
  });

  it('a leading slash anchors a rule to the config root', (t) => {
    const root = createFixture(t, {
      files: {
        'apps/api/index.js': '',
        'vendor/apps/api/index.js': '',
      },
      config: { rules: ['/apps/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['apps']);
  });

  it('a rule may deny everything and explicitly re-allow by subtree', (t) => {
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

    expect(result.ok).toBe(true);
  });

  it('throws RootError for a missing root', (t) => {
    const root = createFixture(t, { config: { rules: [] } });

    const error = captureError(() => checkLayout({ root: path.join(root, 'missing') }));
    expect(error).toBeInstanceOf(RootError);
    expect(error.code).toBe('ROOT_NOT_FOUND');
  });

  it('throws RootError when root is a file', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      config: { rules: [] },
    });

    const error = captureError(() => checkLayout({ root: path.join(root, 'README.md') }));
    expect(error).toBeInstanceOf(RootError);
    expect(error.code).toBe('ROOT_NOT_DIRECTORY');
  });

  it('throws ConfigError for the old allow/deny schema', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      configs: {
        '.structure-lint.yaml': 'allowDirectories:\n  - apps\n',
      },
    });

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_LEGACY_KEY');
    expect(error.message).toContain('allowDirectories');
    expect(error.message).toContain('rules');
  });

  it('throws ConfigError for an unknown key', (t) => {
    const root = createFixture(t, {
      files: { 'README.md': '' },
      configs: {
        '.structure-lint.yaml': 'rules: []\nallow: []\n',
      },
    });

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_UNKNOWN_KEY');
  });

  it('a nested config file itself is never checked as a file', (t) => {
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

    expect(result.ok).toBe(true);
  });

  it('directory names with dots are matched literally', (t) => {
    const root = createFixture(t, {
      files: {
        'release/v1.0/index.js': '',
        'release/v1x0/index.js': '',
      },
      config: { rules: ['release/v1.0/'] },
    });

    const result = checkLayout({ root });

    expect(result.errors.map((error) => error.path)).toEqual(['release/v1.0']);
  });
});
