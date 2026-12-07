import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const MANIFEST_PATH = 'configs/directories.json';

/**
 * @param {string} root
 * @param {object} manifest
 * @param {string} [manifestPath]
 */
export function writeManifest(root, manifest, manifestPath = MANIFEST_PATH) {
  const file = path.join(root, manifestPath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

/**
 * Create a throwaway repository fixture.
 *
 * @param {import('node:test').TestContext} t
 * @param {{
 *   files?: Record<string, string>,
 *   dirs?: string[],
 *   manifest?: object | null,
 *   manifestPath?: string,
 *   git?: boolean
 * }} [options]
 */
// eslint-disable-next-line complexity -- test fixture setup; not worth splitting.
export function createFixture(
  t,
  { files = {}, dirs = [], manifest, manifestPath = MANIFEST_PATH, git = false } = {},
) {
  const root = mkdtempSync(path.join(tmpdir(), 'structure-lint-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  for (const relative of dirs) {
    mkdirSync(path.join(root, relative), { recursive: true });
  }

  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content ?? '');
  }

  if (manifest !== null && manifest !== undefined) {
    writeManifest(root, manifest, manifestPath);
  }

  if (git) {
    initGit(root);
  }

  return root;
}

/**
 * @param {string} root
 * @param {string[]} args
 */
export function runGit(root, args) {
  return spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  });
}

/**
 * @param {string} root
 */
export function initGit(root) {
  const init = runGit(root, ['init', '-q', '-b', 'main']);
  if (init.status !== 0) {
    throw new Error(`git init failed: ${init.stderr}`);
  }
  runGit(root, ['config', 'user.email', 'guard@example.com']);
  runGit(root, ['config', 'user.name', 'Layout Guard']);
  runGit(root, ['config', 'commit.gpgsign', 'false']);
}

/**
 * @param {string} root
 * @param {string} [message]
 * @returns {string} the new commit sha
 */
export function commitAll(root, message = 'fixture') {
  const add = runGit(root, ['add', '-A']);
  if (add.status !== 0) {
    throw new Error(`git add failed: ${add.stderr}`);
  }
  const commit = runGit(root, ['commit', '-qm', message, '--no-verify']);
  if (commit.status !== 0) {
    throw new Error(`git commit failed: ${commit.stderr}`);
  }
  return runGit(root, ['rev-parse', 'HEAD']).stdout.trim();
}

/**
 * @param {object} [overrides]
 */
export function baseManifest(overrides = {}) {
  return {
    directories: ['configs'],
    rootFiles: ['README.md'],
    deny: [],
    openSubtrees: [],
    exclude: [],
    ...overrides,
  };
}
