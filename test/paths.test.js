import { describe, expect, it } from 'vitest';

import { directoryDepth, isWithin, resolveConfigPath } from '../src/paths.js';

describe('paths', () => {
  describe('resolveConfigPath', () => {
    it('returns the relative path unchanged at the check root', () => {
      expect(resolveConfigPath('', 'apps/api')).toBe('apps/api');
    });

    it('joins a nested config directory with the relative path', () => {
      expect(resolveConfigPath('packages', 'apps/api')).toBe('packages/apps/api');
    });

    it('keeps a deeply nested config directory prefix', () => {
      expect(resolveConfigPath('apps/api', 'src/domain')).toBe('apps/api/src/domain');
    });
  });

  describe('isWithin', () => {
    it('treats a path as within itself', () => {
      expect(isWithin('apps', 'apps')).toBe(true);
    });

    it('treats a direct child as within its parent', () => {
      expect(isWithin('apps/api', 'apps')).toBe(true);
    });

    it('treats a deep descendant as within its ancestor', () => {
      expect(isWithin('apps/api/src/domain', 'apps')).toBe(true);
    });

    it('rejects a parent as within its child', () => {
      expect(isWithin('apps', 'apps/api')).toBe(false);
    });

    it('rejects a sibling directory', () => {
      expect(isWithin('apps/web', 'apps/api')).toBe(false);
    });

    it('does not treat a shared prefix as containment', () => {
      expect(isWithin('apps-api', 'apps')).toBe(false);
    });

    it('does not treat a path with a shared prefix segment as containment', () => {
      expect(isWithin('apps2/api', 'apps')).toBe(false);
    });
  });

  describe('directoryDepth', () => {
    it('reports depth 0 for the check root', () => {
      expect(directoryDepth('')).toBe(0);
    });

    it('reports depth 1 for a top-level directory', () => {
      expect(directoryDepth('apps')).toBe(1);
    });

    it('reports depth 2 for a nested directory', () => {
      expect(directoryDepth('apps/api')).toBe(2);
    });

    it('counts every segment of a deeply nested directory', () => {
      expect(directoryDepth('apps/api/src/domain')).toBe(4);
    });
  });
});
