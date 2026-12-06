import { spawnSync } from 'node:child_process';
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

import { GitError } from './errors.js';

/**
 * Directory names that are never part of the checked layout, at any depth.
 */
export const IGNORED_SEGMENTS = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.git',
  '.worktrees',
]);

/**
 * @param {string} candidate
 * @returns {boolean}
 */
export function isIgnoredPath(candidate) {
  return candidate.split('/').some((segment) => IGNORED_SEGMENTS.has(segment));
}

/**
 * Run git in `cwd`. Returns `null` on spawn failure when `allowFailure` is set;
 * a non-zero exit status is returned as-is.
 *
 * @param {string} cwd
 * @param {string[]} args
 * @param {{ allowFailure?: boolean }} [options]
 */
export function runGit(cwd, args, { allowFailure = false } = {}) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });

  if (result.error) {
    if (allowFailure) {
      return null;
    }
    throw new GitError(`could not run git: ${result.error.message}`, {
      code: 'GIT_UNAVAILABLE',
      cause: result.error,
    });
  }

  if (result.status !== 0 && !allowFailure) {
    const detail = (result.stderr || '').trim() || `exit code ${result.status}`;
    throw new GitError(`git ${args.join(' ')} failed: ${detail}`, {
      code: 'GIT_COMMAND_FAILED',
    });
  }

  return result;
}

/**
 * @param {string} cwd
 * @returns {string | null}
 */
export function gitToplevel(cwd) {
  const result = runGit(cwd, ['rev-parse', '--show-toplevel'], { allowFailure: true });
  if (!result || result.status !== 0) {
    return null;
  }
  const output = result.stdout.trim();
  return output === '' ? null : output;
}

/**
 * @param {string} left
 * @param {string} right
 * @returns {boolean}
 */
export function samePath(left, right) {
  try {
    return realpathSync(left) === realpathSync(right);
  } catch {
    return path.resolve(left) === path.resolve(right);
  }
}

function walk(root, relative = '') {
  const collected = [];
  const directory = relative === '' ? root : path.join(root, relative);

  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return collected;
  }

  for (const entry of entries) {
    const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
    if (isIgnoredPath(child)) {
      continue;
    }

    if (entry.isDirectory()) {
      collected.push(...walk(root, child));
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      collected.push(child);
    }
  }

  return collected;
}

function existsOnDisk(root, relative) {
  try {
    lstatSync(path.join(root, relative));
    return true;
  } catch {
    return false;
  }
}

/**
 * List repository-relative files, preferring `git ls-files` when `root` is the
 * top of a git worktree (tracked plus untracked, minus gitignored). Falls back
 * to a filesystem walk for plain directories.
 *
 * Tracked files that were deleted from the working tree are filtered out, so a
 * locally deleted directory is reported as stale instead of still present.
 *
 * @param {string} root
 * @returns {{ files: string[], source: 'git' | 'fs' }}
 */
export function listFiles(root) {
  const toplevel = gitToplevel(root);

  if (toplevel && samePath(toplevel, root)) {
    const result = runGit(root, ['ls-files', '-co', '--exclude-standard', '-z'], {
      allowFailure: true,
    });

    if (result && result.status === 0) {
      const files = result.stdout
        .split('\0')
        .filter(Boolean)
        .map((file) => file.replace(/^\.\//, ''))
        .filter((file) => file !== '' && !isIgnoredPath(file) && existsOnDisk(root, file));

      return { files: [...new Set(files)].sort(), source: 'git' };
    }
  }

  return { files: [...new Set(walk(root))].sort(), source: 'fs' };
}
