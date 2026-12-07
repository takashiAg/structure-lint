import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/errors.js';
import { compilePattern, evaluateRules, matchesRule, parseRule } from '../src/rules.js';

import { captureError } from './helpers.js';

/** @param {string} value */
const rule = (value) => parseRule(value, 'test');

/** @param {string[]} values */
const rules = (values) => values.map((value) => rule(value));

describe('rules (unit)', () => {
  describe('parseRule', () => {
    it('records the raw pattern and compiles a regular expression', () => {
      const parsed = rule('apps/');

      expect(parsed.raw).toBe('apps/');
      expect(parsed.pattern).toBe('apps');
      expect(parsed.negated).toBe(false);
      expect(parsed.directoryOnly).toBe(true);
      expect(parsed.anchored).toBe(false);
      expect(parsed.regex).toBeInstanceOf(RegExp);
    });

    it('strips a leading bang and records negation', () => {
      const parsed = rule('!apps/');

      expect(parsed.negated).toBe(true);
      expect(parsed.pattern).toBe('apps');
      expect(parsed.directoryOnly).toBe(true);
    });

    it('anchors an explicit leading slash and removes it from the pattern', () => {
      const parsed = rule('/apps');

      expect(parsed.anchored).toBe(true);
      expect(parsed.pattern).toBe('apps');
      expect(parsed.directoryOnly).toBe(false);
    });

    it('anchors a pattern that contains a slash implicitly', () => {
      expect(rule('apps/api').anchored).toBe(true);
      expect(rule('apps/api/').anchored).toBe(true);
    });

    it('keeps a bare pattern unanchored', () => {
      expect(rule('apps').anchored).toBe(false);
      expect(rule('*.log').anchored).toBe(false);
    });

    it('records directory-only and negation together', () => {
      const parsed = rule('!**/generated/');

      expect(parsed.negated).toBe(true);
      expect(parsed.directoryOnly).toBe(true);
      expect(parsed.pattern).toBe('**/generated');
      expect(parsed.anchored).toBe(true);
    });

    it('accepts literal spaces inside a pattern', () => {
      const parsed = rule('foo bar');

      expect(matchesRule(parsed, 'foo bar')).toBe(true);
      expect(matchesRule(parsed, 'foo-bar')).toBe(false);
    });

    it('rejects a non-string pattern with CONFIG_INVALID_VALUE', () => {
      for (const value of [1, null, true, [], { pattern: '*' }]) {
        const error = captureError(() => parseRule(value, 'test'));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID_VALUE');
        expect(error.message).toBe('test: expected a string pattern.');
      }
    });

    it('rejects empty and malformed negation with CONFIG_INVALID_PATTERN', () => {
      for (const value of ['', '!', '!!foo']) {
        const error = captureError(() => rule(value));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID_PATTERN');
      }
    });

    it('rejects paths that are not config-relative', () => {
      for (const value of ['../foo', 'foo/../bar', './foo', '.', 'foo/.', '/', '//foo']) {
        const error = captureError(() => rule(value));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID_PATTERN');
      }
    });

    it('rejects backslashes and Windows absolute paths', () => {
      for (const value of ['foo\\bar', 'C:/foo', 'C:\\foo']) {
        const error = captureError(() => rule(value));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID_PATTERN');
      }
    });

    it('rejects unsupported glob syntax', () => {
      for (const value of ['?', '[abc]', '{a,b}', 'foo***']) {
        const error = captureError(() => rule(value));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_UNSUPPORTED_PATTERN');
      }
    });

    it('rejects leading and trailing whitespace', () => {
      for (const value of [' foo', 'foo ', ' foo ']) {
        const error = captureError(() => rule(value));

        expect(error).toBeInstanceOf(ConfigError);
        expect(error.code).toBe('CONFIG_INVALID_PATTERN');
        expect(error.message).toContain('whitespace');
      }
    });
  });

  describe('compilePattern', () => {
    it('compiles a bare star to match one segment at any depth', () => {
      const regex = compilePattern(rule('*'));

      expect(regex.test('apps')).toBe(true);
      expect(regex.test('a/b')).toBe(true);
      expect(regex.test('a/b/c')).toBe(true);
      expect(regex.test('apps/api/src')).toBe(true);
    });

    it('compiles a double star to match any non-empty path', () => {
      const regex = compilePattern(rule('**'));

      expect(regex.test('apps')).toBe(true);
      expect(regex.test('apps/api/src')).toBe(true);
      expect(regex.test('')).toBe(false);
    });

    it('compiles a trailing double star to descendants only', () => {
      const regex = compilePattern(rule('apps/**'));

      expect(regex.test('apps')).toBe(false);
      expect(regex.test('apps/api')).toBe(true);
      expect(regex.test('apps/api/src')).toBe(true);
    });

    it('compiles a leading double star to that name at any depth', () => {
      const regex = compilePattern(rule('**/generated'));

      expect(regex.test('generated')).toBe(true);
      expect(regex.test('a/generated')).toBe(true);
      expect(regex.test('a/b/generated')).toBe(true);
      expect(regex.test('generated/child')).toBe(false);
    });

    it('compiles a middle double star to zero or more segments', () => {
      const regex = compilePattern(rule('a/**/b'));

      expect(regex.test('a/b')).toBe(true);
      expect(regex.test('a/x/b')).toBe(true);
      expect(regex.test('a/x/y/b')).toBe(true);
      expect(regex.test('a/b/c')).toBe(false);
    });

    it('escapes regular-expression metacharacters in literals', () => {
      const dots = compilePattern(rule('v1.0'));
      const plus = compilePattern(rule('c++'));

      expect(dots.test('v1.0')).toBe(true);
      expect(dots.test('v1x0')).toBe(false);
      expect(plus.test('c++')).toBe(true);
      expect(plus.test('ccc')).toBe(false);
    });

    it('keeps a single star inside one segment', () => {
      const regex = compilePattern(rule('a/*/c'));

      expect(regex.test('a/b/c')).toBe(true);
      expect(regex.test('a/b/d/c')).toBe(false);
    });
  });

  describe('matchesRule', () => {
    it('treats a target as a directory by default', () => {
      const parsed = rule('apps/');

      expect(matchesRule(parsed, 'apps')).toBe(true);
      expect(matchesRule(parsed, 'apps', {})).toBe(true);
    });

    it('does not apply a directory-only rule to a file', () => {
      const parsed = rule('apps/');

      expect(matchesRule(parsed, 'apps', { isDirectory: false })).toBe(false);
    });

    it('applies a pattern without a trailing slash to files', () => {
      const parsed = rule('*.log');

      expect(matchesRule(parsed, 'debug.log', { isDirectory: false })).toBe(true);
    });
  });

  describe('evaluateRules', () => {
    it('allows everything when no rule matches', () => {
      const result = evaluateRules(rules(['apps/']), 'src');

      expect(result.allowed).toBe(true);
      expect(result.matched).toBeNull();
    });

    it('returns the matched rule object', () => {
      const list = rules(['*', '!apps/']);
      const result = evaluateRules(list, 'apps');

      expect(result.allowed).toBe(true);
      expect(result.matched).toBe(list[1]);
    });

    it('lets the last matching rule win', () => {
      const list = rules(['!apps/', 'apps/']);

      expect(evaluateRules(list, 'apps').allowed).toBe(false);
      expect(evaluateRules(list, 'apps').matched.raw).toBe('apps/');
    });

    it('handles an empty rule list', () => {
      expect(evaluateRules([], 'apps')).toEqual({ allowed: true, matched: null });
    });
  });
});
