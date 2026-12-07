import { describe, expect, it } from 'vitest';

import { evaluateRules, matchesRule, parseRule } from '../src/rules.js';

describe('rule matching', () => {
  /** @param {string} value */
  const rule = (value) => parseRule(value, 'test');

  /** @param {string[]} values */
  const rules = (values) => values.map((value) => rule(value));

  it('"*" matches one directory name at any depth', () => {
    const pattern = rule('*');

    expect(matchesRule(pattern, 'apps')).toBe(true);
    expect(matchesRule(pattern, 'apps/api')).toBe(true);
    expect(matchesRule(pattern, 'a/b/c')).toBe(true);
    expect(matchesRule(pattern, 'apps/api/src')).toBe(true);
  });

  it('a bare name matches that name at any depth, not its children', () => {
    const pattern = rule('apps');

    expect(matchesRule(pattern, 'apps')).toBe(true);
    expect(matchesRule(pattern, 'x/apps')).toBe(true);
    expect(matchesRule(pattern, 'x/y/apps')).toBe(true);
    expect(matchesRule(pattern, 'apps/api')).toBe(false);
  });

  it('a bare wildcard name matches a suffix at any depth', () => {
    const pattern = rule('*.log');

    expect(matchesRule(pattern, 'debug.log')).toBe(true);
    expect(matchesRule(pattern, 'a/debug.log')).toBe(true);
    expect(matchesRule(pattern, 'debug.log/archive')).toBe(false);
  });

  it('a pattern containing a slash is anchored to the config directory', () => {
    const pattern = rule('apps/*');

    expect(matchesRule(pattern, 'apps/api')).toBe(true);
    expect(matchesRule(pattern, 'apps/api/src')).toBe(false);
    expect(matchesRule(pattern, 'x/apps/api')).toBe(false);
  });

  it('"apps/**" matches descendants but not apps itself', () => {
    const pattern = rule('apps/**');

    expect(matchesRule(pattern, 'apps')).toBe(false);
    expect(matchesRule(pattern, 'apps/api')).toBe(true);
    expect(matchesRule(pattern, 'apps/api/src')).toBe(true);
  });

  it('"**/generated" matches that name at any depth', () => {
    const pattern = rule('**/generated');

    expect(matchesRule(pattern, 'generated')).toBe(true);
    expect(matchesRule(pattern, 'a/generated')).toBe(true);
    expect(matchesRule(pattern, 'a/b/generated')).toBe(true);
    expect(matchesRule(pattern, 'generated/child')).toBe(false);
  });

  it('"a/**/b" matches zero or more segments in the middle', () => {
    const pattern = rule('a/**/b');

    expect(matchesRule(pattern, 'a/b')).toBe(true);
    expect(matchesRule(pattern, 'a/x/b')).toBe(true);
    expect(matchesRule(pattern, 'a/x/y/b')).toBe(true);
    expect(matchesRule(pattern, 'a/b/c')).toBe(false);
  });

  it('a leading slash anchors a bare name to the config directory', () => {
    const pattern = rule('/apps');

    expect(matchesRule(pattern, 'apps')).toBe(true);
    expect(matchesRule(pattern, 'x/apps')).toBe(false);
  });

  it('a trailing slash marks a directory-only rule', () => {
    const pattern = rule('apps/');

    expect(matchesRule(pattern, 'apps', { isDirectory: true })).toBe(true);
    expect(matchesRule(pattern, 'apps', { isDirectory: false })).toBe(false);
  });

  it('the last matching rule wins: deny then re-allow', () => {
    const result = evaluateRules(rules(['*', '!apps/']), 'apps');

    expect(result.allowed).toBe(true);
    expect(result.matched.raw).toBe('!apps/');
  });

  it('the last matching rule wins: allow then deny', () => {
    const result = evaluateRules(rules(['!apps/', 'apps/']), 'apps');

    expect(result.allowed).toBe(false);
    expect(result.matched.raw).toBe('apps/');
  });

  it('the default is allow when nothing matches', () => {
    const result = evaluateRules(rules(['apps/']), 'src');

    expect(result.allowed).toBe(true);
    expect(result.matched).toBe(null);
  });

  it('a wildcard deny with an explicit allow denies deeper unlisted paths', () => {
    const list = rules(['*', '!apps/', '!apps/api/']);

    expect(evaluateRules(list, 'apps').allowed).toBe(true);
    expect(evaluateRules(list, 'apps/api').allowed).toBe(true);
    expect(evaluateRules(list, 'apps/api/src').allowed).toBe(false);
    expect(evaluateRules(list, 'apps/web').allowed).toBe(false);
  });

  it('"**" on its own matches every directory path', () => {
    const pattern = rule('**');

    expect(matchesRule(pattern, 'apps')).toBe(true);
    expect(matchesRule(pattern, 'apps/api/src')).toBe(true);
  });

  it('a deny rule on a parent matches its descendants too', () => {
    const list = rules(['apps/**', '!apps/api/']);

    expect(evaluateRules(list, 'apps/api').allowed).toBe(true);
    expect(evaluateRules(list, 'apps/api/src').allowed).toBe(false);
  });

  it('literal dots are escaped', () => {
    const pattern = rule('v1.0');

    expect(matchesRule(pattern, 'v1.0')).toBe(true);
    expect(matchesRule(pattern, 'v1x0')).toBe(false);
  });

  it('"*" never crosses a slash inside an anchored pattern', () => {
    const pattern = rule('a/*/c');

    expect(matchesRule(pattern, 'a/b/c')).toBe(true);
    expect(matchesRule(pattern, 'a/b/d/c')).toBe(false);
  });

  it('a bare negation matches the same name, not its children', () => {
    const list = rules(['apps/api', '!apps']);

    expect(evaluateRules(list, 'apps').allowed).toBe(true);
    expect(evaluateRules(list, 'apps/api').allowed).toBe(false);
  });
});
