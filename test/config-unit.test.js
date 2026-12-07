import { describe, expect, it } from 'vitest';

import { configsForDirectory, relativeToConfig } from '../src/config.js';

/** @param {string} dir */
const config = (dir) => ({
  dir,
  file: dir === '' ? '.structure-lint.yaml' : `${dir}/.structure-lint.yaml`,
  config: { rules: [] },
});

describe('config (unit)', () => {
  describe('configsForDirectory', () => {
    it('applies a root config to nested directories', () => {
      const root = config('');

      expect(configsForDirectory([root], 'apps')).toEqual([root]);
      expect(configsForDirectory([root], 'apps/api')).toEqual([root]);
    });

    it('does not apply a root config to the root itself', () => {
      expect(configsForDirectory([config('')], '')).toEqual([]);
    });

    it('applies a nested config strictly inside its own directory', () => {
      const apps = config('apps');

      expect(configsForDirectory([apps], 'apps/api')).toEqual([apps]);
      expect(configsForDirectory([apps], 'apps')).toEqual([]);
    });

    it('does not apply a nested config to a sibling subtree', () => {
      expect(configsForDirectory([config('apps')], 'other/api')).toEqual([]);
    });

    it('returns applicable configs parent first', () => {
      const root = config('');
      const apps = config('apps');
      const api = config('apps/api');

      expect(configsForDirectory([api, root, apps], 'apps/api/src')).toEqual([root, apps, api]);
    });

    it('sorts configs of the same depth by directory name', () => {
      const apps = config('apps');
      const tools = config('tools');

      expect(configsForDirectory([tools, apps], 'apps/api')).toEqual([apps]);
    });
  });

  describe('relativeToConfig', () => {
    it('returns the directory unchanged for a root config', () => {
      expect(relativeToConfig('apps/api', '')).toBe('apps/api');
    });

    it('strips the config directory prefix', () => {
      expect(relativeToConfig('apps/api/src', 'apps')).toBe('api/src');
    });

    it('strips a deeply nested config directory prefix', () => {
      expect(relativeToConfig('apps/api/src', 'apps/api')).toBe('src');
    });
  });
});
