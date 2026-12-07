import { rmSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { GitError } from '../src/errors.js';
import {
  IGNORED_SEGMENTS,
  gitToplevel,
  isIgnoredPath,
  listFiles,
  runGit,
  samePath,
} from '../src/scan.js';

import { captureError, commitAll, createFixture, writeFixtureFile } from './helpers.js';

describe('scan (unit)', () => {
  describe('isIgnoredPath', () => {
    it('exposes the ignored directory names', () => {
      expect([...IGNORED_SEGMENTS].sort()).toEqual([
        '.git',
        '.worktrees',
        'coverage',
        'dist',
        'node_modules',
      ]);
    });

    it('ignores dependency, build and VCS directories at any depth', () => {
      expect(isIgnoredPath('node_modules')).toBe(true);
      expect(isIgnoredPath('apps/api/node_modules')).toBe(true);
      expect(isIgnoredPath('dist/bundle.js')).toBe(true);
      expect(isIgnoredPath('coverage/lcov.info')).toBe(true);
      expect(isIgnoredPath('.git/HEAD')).toBe(true);
      expect(isIgnoredPath('.worktrees/task/src/a.js')).toBe(true);
    });

    it('does not ignore names that merely contain an ignored segment', () => {
      expect(isIgnoredPath('src')).toBe(false);
      expect(isIgnoredPath('mydist/file.js')).toBe(false);
      expect(isIgnoredPath('node_modules_backup/file.js')).toBe(false);
    });
  });

  describe('listFiles', () => {
    it('walks a plain directory and sorts the result', (t) => {
      const root = createFixture(t, {
        files: {
          'src/index.js': '',
          'a.txt': '',
          'dist/bundle.js': '',
          'node_modules/pkg/index.js': '',
        },
        config: { rules: [] },
      });

      const scan = listFiles(root);

      expect(scan.source).toBe('fs');
      expect(scan.files).toEqual(['.structure-lint.yaml', 'a.txt', 'src/index.js']);
    });

    it('uses git ls-files inside a git worktree', (t) => {
      const root = createFixture(t, {
        files: { 'b.txt': '', 'a.txt': '', 'node_modules/pkg/index.js': '' },
        config: { rules: [] },
        git: true,
      });

      const scan = listFiles(root);

      expect(scan.source).toBe('git');
      expect(scan.files).toEqual(['.structure-lint.yaml', 'a.txt', 'b.txt']);
    });

    it('includes untracked files alongside tracked files', (t) => {
      const root = createFixture(t, { files: { 'tracked.txt': '' }, git: true });
      commitAll(root);
      writeFixtureFile(root, 'untracked.txt', '');

      expect(listFiles(root).files).toEqual(['tracked.txt', 'untracked.txt']);
    });

    it('filters out tracked files deleted from the working tree', (t) => {
      const root = createFixture(t, { files: { 'old.txt': '', 'keep.txt': '' }, git: true });
      commitAll(root);
      rmSync(path.join(root, 'old.txt'));

      expect(listFiles(root).files).toEqual(['keep.txt']);
    });
  });

  describe('gitToplevel', () => {
    it('returns null outside a git worktree', (t) => {
      const root = createFixture(t, { files: { 'README.md': '' } });

      expect(gitToplevel(root)).toBeNull();
    });

    it('returns the worktree root for a git repository', (t) => {
      const root = createFixture(t, { files: { 'README.md': '' }, git: true });

      expect(samePath(gitToplevel(root), root)).toBe(true);
    });
  });

  describe('runGit', () => {
    it('throws GitError when git exits non-zero', (t) => {
      const root = createFixture(t, { files: { 'README.md': '' }, git: true });

      const error = captureError(() => runGit(root, ['rev-parse', '--verify', 'missing']));

      expect(error).toBeInstanceOf(GitError);
      expect(error.code).toBe('GIT_COMMAND_FAILED');
      expect(error.message).toContain('git rev-parse --verify missing failed');
    });

    it('returns the failing result when allowFailure is set', (t) => {
      const root = createFixture(t, { files: { 'README.md': '' }, git: true });

      const result = runGit(root, ['rev-parse', '--verify', 'missing'], {
        allowFailure: true,
      });

      expect(result.status).not.toBe(0);
    });
  });

  describe('samePath', () => {
    it('compares the same directory as equal', (t) => {
      const root = createFixture(t, { files: { 'README.md': '' } });

      expect(samePath(root, root)).toBe(true);
    });

    it('compares different directories as unequal', (t) => {
      const left = createFixture(t, { files: { 'README.md': '' } });
      const right = createFixture(t, { files: { 'README.md': '' } });

      expect(samePath(left, right)).toBe(false);
    });
  });
});
