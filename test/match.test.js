import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluateRules, matchesRule, parseRule } from '../src/rules.js';

/** @param {string} value */
const rule = (value) => parseRule(value, 'test');

/** @param {string[]} values */
const rules = (values) => values.map((value) => rule(value));

test('"*" matches one directory name at any depth', () => {
  const pattern = rule('*');

  assert.equal(matchesRule(pattern, 'apps'), true);
  assert.equal(matchesRule(pattern, 'apps/api'), true);
  assert.equal(matchesRule(pattern, 'a/b/c'), true);
  assert.equal(matchesRule(pattern, 'apps/api/src'), true);
});

test('a bare name matches that name at any depth, not its children', () => {
  const pattern = rule('apps');

  assert.equal(matchesRule(pattern, 'apps'), true);
  assert.equal(matchesRule(pattern, 'x/apps'), true);
  assert.equal(matchesRule(pattern, 'x/y/apps'), true);
  assert.equal(matchesRule(pattern, 'apps/api'), false);
});

test('a bare wildcard name matches a suffix at any depth', () => {
  const pattern = rule('*.log');

  assert.equal(matchesRule(pattern, 'debug.log'), true);
  assert.equal(matchesRule(pattern, 'a/debug.log'), true);
  assert.equal(matchesRule(pattern, 'debug.log/archive'), false);
});

test('a pattern containing a slash is anchored to the config directory', () => {
  const pattern = rule('apps/*');

  assert.equal(matchesRule(pattern, 'apps/api'), true);
  assert.equal(matchesRule(pattern, 'apps/api/src'), false);
  assert.equal(matchesRule(pattern, 'x/apps/api'), false);
});

test('"apps/**" matches descendants but not apps itself', () => {
  const pattern = rule('apps/**');

  assert.equal(matchesRule(pattern, 'apps'), false);
  assert.equal(matchesRule(pattern, 'apps/api'), true);
  assert.equal(matchesRule(pattern, 'apps/api/src'), true);
});

test('"**/generated" matches that name at any depth', () => {
  const pattern = rule('**/generated');

  assert.equal(matchesRule(pattern, 'generated'), true);
  assert.equal(matchesRule(pattern, 'a/generated'), true);
  assert.equal(matchesRule(pattern, 'a/b/generated'), true);
  assert.equal(matchesRule(pattern, 'generated/child'), false);
});

test('"a/**/b" matches zero or more segments in the middle', () => {
  const pattern = rule('a/**/b');

  assert.equal(matchesRule(pattern, 'a/b'), true);
  assert.equal(matchesRule(pattern, 'a/x/b'), true);
  assert.equal(matchesRule(pattern, 'a/x/y/b'), true);
  assert.equal(matchesRule(pattern, 'a/b/c'), false);
});

test('a leading slash anchors a bare name to the config directory', () => {
  const pattern = rule('/apps');

  assert.equal(matchesRule(pattern, 'apps'), true);
  assert.equal(matchesRule(pattern, 'x/apps'), false);
});

test('a trailing slash marks a directory-only rule', () => {
  const pattern = rule('apps/');

  assert.equal(matchesRule(pattern, 'apps', { isDirectory: true }), true);
  assert.equal(matchesRule(pattern, 'apps', { isDirectory: false }), false);
});

test('the last matching rule wins: deny then re-allow', () => {
  const result = evaluateRules(rules(['*', '!apps/']), 'apps');

  assert.equal(result.allowed, true);
  assert.equal(result.matched.raw, '!apps/');
});

test('the last matching rule wins: allow then deny', () => {
  const result = evaluateRules(rules(['!apps/', 'apps/']), 'apps');

  assert.equal(result.allowed, false);
  assert.equal(result.matched.raw, 'apps/');
});

test('the default is allow when nothing matches', () => {
  const result = evaluateRules(rules(['apps/']), 'src');

  assert.equal(result.allowed, true);
  assert.equal(result.matched, null);
});

test('a wildcard deny with an explicit allow denies deeper unlisted paths', () => {
  const list = rules(['*', '!apps/', '!apps/api/']);

  assert.equal(evaluateRules(list, 'apps').allowed, true);
  assert.equal(evaluateRules(list, 'apps/api').allowed, true);
  assert.equal(evaluateRules(list, 'apps/api/src').allowed, false);
  assert.equal(evaluateRules(list, 'apps/web').allowed, false);
});

test('"**" on its own matches every directory path', () => {
  const pattern = rule('**');

  assert.equal(matchesRule(pattern, 'apps'), true);
  assert.equal(matchesRule(pattern, 'apps/api/src'), true);
});

test('a deny rule on a parent matches its descendants too', () => {
  const list = rules(['apps/**', '!apps/api/']);

  assert.equal(evaluateRules(list, 'apps/api').allowed, true);
  assert.equal(evaluateRules(list, 'apps/api/src').allowed, false);
});

test('literal dots are escaped', () => {
  const pattern = rule('v1.0');

  assert.equal(matchesRule(pattern, 'v1.0'), true);
  assert.equal(matchesRule(pattern, 'v1x0'), false);
});

test('"*" never crosses a slash inside an anchored pattern', () => {
  const pattern = rule('a/*/c');

  assert.equal(matchesRule(pattern, 'a/b/c'), true);
  assert.equal(matchesRule(pattern, 'a/b/d/c'), false);
});

test('a bare negation matches the same name, not its children', () => {
  const list = rules(['apps/api', '!apps']);

  assert.equal(evaluateRules(list, 'apps').allowed, true);
  assert.equal(evaluateRules(list, 'apps/api').allowed, false);
});
