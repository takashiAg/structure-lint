import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/errors.js';
import { checkLayout } from '../src/index.js';

import { captureError, createFixture } from './helpers.js';

describe('config formats', () => {
  /**
   * @param {import('vitest').TestContext} t
   * @param {string} configFile
   * @param {string} content
   */
  function fixtureWithConfig(t, configFile, content) {
    return createFixture(t, {
      files: {
        'README.md': '',
        'apps/api/index.js': '',
        'apps/web/index.js': '',
      },
      configs: { [configFile]: content },
    });
  }

  /**
   * @param {string} root
   * @returns {string[]}
   */
  function deniedPaths(root) {
    return checkLayout({ root }).errors.map((error) => error.path);
  }

  it('.structure-lint.yaml is discovered and parsed', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.yaml', 'rules:\n  - "apps/web/"\n');

    expect(deniedPaths(root)).toEqual(['apps/web']);
  });

  it('.structure-lint.yml is discovered and parsed', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.yml', 'rules:\n  - "apps/web/"\n');

    expect(deniedPaths(root)).toEqual(['apps/web']);
  });

  it('.structure-lint.jsonc supports comments and trailing commas', (t) => {
    const root = fixtureWithConfig(
      t,
      '.structure-lint.jsonc',
      `{
    // deny the web app
    "rules": [
      "apps/web/",
    ],
  }
  `,
    );

    expect(deniedPaths(root)).toEqual(['apps/web']);
  });

  it('.structure-lint.json5 supports unquoted keys and trailing commas', (t) => {
    const root = fixtureWithConfig(
      t,
      '.structure-lint.json5',
      `{
    rules: ['apps/web/',],
  }
  `,
    );

    expect(deniedPaths(root)).toEqual(['apps/web']);
  });

  it('.structure-lint.json is discovered and parsed', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.json', '{"rules":["apps/web/"]}\n');

    expect(deniedPaths(root)).toEqual(['apps/web']);
  });

  it('.json is strict: comments are rejected', (t) => {
    const root = fixtureWithConfig(
      t,
      '.structure-lint.json',
      `{
    // comments are not JSON
    "rules": ["apps/web/"]
  }
  `,
    );

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_JSON');
  });

  it('.json is strict: trailing commas are rejected', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.json', '{"rules":["apps/web/",]}\n');

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_JSON');
  });

  it('malformed YAML raises CONFIG_INVALID_YAML', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.yaml', 'rules: [\n');

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_YAML');
  });

  it('malformed JSONC raises CONFIG_INVALID_JSONC', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.jsonc', '{ "rules": [ }\n');

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_JSONC');
  });

  it('malformed JSON5 raises CONFIG_INVALID_JSON5', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.json5', '{ rules: [ }\n');

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_JSON5');
  });

  it('malformed JSON raises CONFIG_INVALID_JSON', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.json', '{ "rules": ["apps/web/"]\n');

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID_JSON');
  });

  it('an empty config file raises CONFIG_INVALID', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.yaml', '');

    const error = captureError(() => checkLayout({ root }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_INVALID');
  });

  it('--manifest rejects an unsupported extension', (t) => {
    const root = fixtureWithConfig(t, '.structure-lint.toml', 'rules = []\n');

    const error = captureError(() => checkLayout({ root, manifest: '.structure-lint.toml' }));
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe('CONFIG_UNSUPPORTED_FORMAT');
  });
});
