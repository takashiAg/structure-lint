import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import YAML from 'yaml';

export const CONFIG_FILE = '.structure-lint.yaml';

/**
 * @param {string} root
 * @param {string} relative
 * @param {string} content
 */
export function writeFixtureFile(root, relative, content) {
  const file = path.join(root, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/**
 * Run `fn` and return the error it throws. Fails when nothing is thrown.
 *
 * @param {() => unknown} fn
 * @param {string} [message]
 * @returns {Error}
 */
export function captureError(fn, message = 'expected the function to throw') {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error(message);
}

/**
 * Create a throwaway repository fixture.
 *
 * @param {import('vitest').TestContext} t
 * @param {{
 *   files?: Record<string, string>,
 *   dirs?: string[],
 *   rules?: string[],
 *   config?: object,
 *   configs?: Record<string, string>,
 *   git?: boolean
 * }} [options]
 */
// eslint-disable-next-line complexity -- fixture builder handles many optional inputs
export function createFixture(
  t,
  { files = {}, dirs = [], rules, config, configs = {}, git = false } = {},
) {
  const root = mkdtempSync(path.join(tmpdir(), 'structure-lint-'));
  const cleanup = () => rmSync(root, { recursive: true, force: true });

  if (typeof t?.onTestFinished === 'function') {
    t.onTestFinished(cleanup);
  } else {
    t.after(cleanup);
  }

  for (const relative of dirs) {
    mkdirSync(path.join(root, relative), { recursive: true });
  }

  for (const [relative, content] of Object.entries(files)) {
    writeFixtureFile(root, relative, content ?? '');
  }

  if (config !== undefined) {
    writeFixtureFile(root, CONFIG_FILE, YAML.stringify(config));
  } else if (rules !== undefined) {
    writeFixtureFile(root, CONFIG_FILE, YAML.stringify({ rules }));
  }

  for (const [relative, content] of Object.entries(configs)) {
    writeFixtureFile(root, relative, content);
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
 * A YAML config body with the given rules.
 *
 * @param {string[]} rules
 */
export function rulesYaml(rules) {
  return YAML.stringify({ rules });
}
