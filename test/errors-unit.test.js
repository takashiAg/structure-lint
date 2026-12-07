import { describe, expect, it } from 'vitest';

import { ConfigError, GitError, LayoutGuardError, RootError } from '../src/errors.js';

describe('errors (unit)', () => {
  it('defaults LayoutGuardError to a stable code and its own name', () => {
    const error = new LayoutGuardError('boom');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('LayoutGuardError');
    expect(error.code).toBe('LAYOUT_GUARD_ERROR');
    expect(error.message).toBe('boom');
  });

  it('keeps a custom code on LayoutGuardError', () => {
    const error = new LayoutGuardError('boom', { code: 'CUSTOM' });

    expect(error.code).toBe('CUSTOM');
  });

  it('keeps the cause when one is provided', () => {
    const cause = new Error('root cause');
    const error = new LayoutGuardError('boom', { cause });

    expect(error.cause).toBe(cause);
  });

  it('leaves cause undefined when none is provided', () => {
    expect(new LayoutGuardError('boom').cause).toBeUndefined();
  });

  it('defaults ConfigError to CONFIG_INVALID', () => {
    const error = new ConfigError('bad config');

    expect(error).toBeInstanceOf(LayoutGuardError);
    expect(error.name).toBe('ConfigError');
    expect(error.code).toBe('CONFIG_INVALID');
  });

  it('allows a custom ConfigError code', () => {
    expect(new ConfigError('bad config', { code: 'CONFIG_NOT_FOUND' }).code).toBe(
      'CONFIG_NOT_FOUND',
    );
  });

  it('defaults RootError to ROOT_INVALID', () => {
    const error = new RootError('bad root');

    expect(error).toBeInstanceOf(LayoutGuardError);
    expect(error.name).toBe('RootError');
    expect(error.code).toBe('ROOT_INVALID');
  });

  it('allows a custom RootError code', () => {
    expect(new RootError('bad root', { code: 'ROOT_NOT_FOUND' }).code).toBe('ROOT_NOT_FOUND');
  });

  it('defaults GitError to GIT_ERROR', () => {
    const error = new GitError('git failed');

    expect(error).toBeInstanceOf(LayoutGuardError);
    expect(error.name).toBe('GitError');
    expect(error.code).toBe('GIT_ERROR');
  });

  it('allows a custom GitError code and cause', () => {
    const cause = new Error('spawn failed');
    const error = new GitError('git failed', { code: 'GIT_UNAVAILABLE', cause });

    expect(error.code).toBe('GIT_UNAVAILABLE');
    expect(error.cause).toBe(cause);
  });
});
