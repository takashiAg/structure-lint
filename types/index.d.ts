/**
 * Type definitions for @takashiag/structure-lint 0.2.0.
 */

export type ConfigFormat = 'yaml' | 'jsonc' | 'json5' | 'json' | 'object';

export interface DirectoryMetadata {
  summary?: string;
  dependsOn?: string[];
}

export interface LayoutConfig {
  /**
   * Gitignore-style rules, relative to the directory containing the config.
   * A pattern denies a matching directory; `!pattern` re-allows it. The default
   * is allow and the last matching rule wins.
   */
  rules?: string[] | null | undefined;
  /**
   * Documentation-only metadata keyed by a config-relative directory path.
   * The guard ignores it; loadConfig() exposes it to docs generators.
   */
  metadata?: Record<string, DirectoryMetadata>;
}

export interface CheckLayoutOptions {
  /** Scan root. Defaults to the current git worktree, then cwd. */
  root?: string;
  /**
   * Use exactly one config file or inline object instead of discovering
   * nested configs. A path is relative to `root`; its patterns are relative
   * to the file's directory.
   */
  manifest?: string | LayoutConfig;
}

export interface ConfigSource {
  /** Repository-relative config file name, or "manifest" for an inline object. */
  name: string;
  /** Directory the config governs, relative to the check root ('' for root). */
  dir: string;
  format: ConfigFormat;
  /** Number of rules in the file. */
  rules: number;
}

export interface LayoutIssue {
  severity: 'error' | 'warning';
  /** Stable identifier, e.g. DIRECTORY_DENIED. */
  code: string;
  path: string;
  message: string;
  /** The rule that produced a DIRECTORY_DENIED error. */
  rule?: string | null;
  /** The config file that contains that rule. */
  config?: string | null;
}

export interface LayoutMetadataEntry extends DirectoryMetadata {
  /** Repository-relative directory path. */
  path: string;
  dependsOn: string[];
  /** Config file that declared this entry. */
  config: string;
}

export interface LoadConfigResult {
  root: string;
  configs: ConfigSource[];
  metadata: LayoutMetadataEntry[];
}

export interface LayoutResult {
  ok: boolean;
  root: string;
  config: { name: string; dir: string; path: string | null };
  configs: ConfigSource[];
  /** Repository-relative documentation metadata, if any. */
  metadata: LayoutMetadataEntry[];
  scan: {
    source: 'git' | 'fs';
    files: number;
    directories: number;
  };
  rules: { count: number };
  errors: LayoutIssue[];
  warnings: LayoutIssue[];
}

/** Base class for invalid input errors. `code` is stable and machine-readable. */
export declare class LayoutGuardError extends Error {
  code: string;
  constructor(message: string, options?: { code?: string; cause?: unknown });
}

export declare class ConfigError extends LayoutGuardError {}
export declare class RootError extends LayoutGuardError {}
export declare class GitError extends LayoutGuardError {}

/** Config file names in discovery precedence order. */
export declare const CONFIG_FILENAMES: readonly string[];

export declare function loadConfig(options?: CheckLayoutOptions): LoadConfigResult;
export declare function checkLayout(options?: CheckLayoutOptions): LayoutResult;
