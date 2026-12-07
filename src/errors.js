/**
 * Errors thrown for invalid input: unusable roots, unreadable or invalid
 * configuration and git failures. Layout violations are not thrown; they are
 * returned in `checkLayout().errors` so callers can decide how to report them.
 */

export class LayoutGuardError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, cause?: unknown }} [options]
   */
  constructor(message, options = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    /** Stable machine-readable identifier for programmatic handling. */
    this.code = options.code ?? 'LAYOUT_GUARD_ERROR';
  }
}

export class ConfigError extends LayoutGuardError {
  /**
   * @param {string} message
   * @param {{ code?: string, cause?: unknown }} [options]
   */
  constructor(message, options = {}) {
    super(message, { code: options.code ?? 'CONFIG_INVALID', cause: options.cause });
  }
}

export class RootError extends LayoutGuardError {
  /**
   * @param {string} message
   * @param {{ code?: string, cause?: unknown }} [options]
   */
  constructor(message, options = {}) {
    super(message, { code: options.code ?? 'ROOT_INVALID', cause: options.cause });
  }
}

export class GitError extends LayoutGuardError {
  /**
   * @param {string} message
   * @param {{ code?: string, cause?: unknown }} [options]
   */
  constructor(message, options = {}) {
    super(message, { code: options.code ?? 'GIT_ERROR', cause: options.cause });
  }
}
