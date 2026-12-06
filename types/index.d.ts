/**
 * Type definitions for @takashiag/structure-lint 0.1.0.
 */

export interface DirectoryEntry {
  /** Repository-relative POSIX path. */
  path: string;
  /** Optional human-readable description; ignored by the check. */
  summary?: string;
  /** Optional list of directory paths this one depends on; ignored by the check. */
  dependsOn?: string[];
}

export type DirectoryDeclaration = string | DirectoryEntry;

export interface LayoutManifest {
  /** Every directory that may exist, outside open subtrees and excludes. */
  directories: DirectoryDeclaration[];
  /** Exact names of files allowed directly under the repository root. */
  rootFiles: string[];
  /** Paths that are always violations, even when declared. */
  deny?: string[];
  /** Declared roots whose descendants need no manifest entries. */
  openSubtrees?: string[];
  /** Paths skipped entirely. */
  exclude?: string[];
}

export interface CheckLayoutOptions {
  /** Repository root. Defaults to the current git worktree, then cwd. */
  root?: string;
  /** Manifest path relative to root, or an inline manifest object. */
  manifest?: string | LayoutManifest;
  /** Git ref holding the previous manifest; adds informational changes and hints. */
  base?: string | null;
}

export type IssueSeverity = 'error' | 'warning';

export interface LayoutIssue {
  severity: IssueSeverity;
  /** Stable identifier, e.g. DIRECTORY_UNDECLARED or STALE_DIRECTORY. */
  code: string;
  path: string;
  message: string;
  /** Base ref in which the path was still declared, for stale warnings. */
  since?: string;
}

export interface ManifestChanges {
  directories: { added: string[]; removed: string[] };
  rootFiles: { added: string[]; removed: string[] };
}

export interface BaseInfo {
  ref: string;
  sha: string;
  /** True when the manifest did not exist at the base commit. */
  bootstrap: boolean;
  changes: ManifestChanges | null;
}

export interface LayoutResult {
  ok: boolean;
  root: string;
  manifest: { name: string; path: string | null };
  base: BaseInfo | null;
  scan: {
    source: 'git' | 'fs';
    files: number;
    directories: number;
  };
  declared: { directories: number; rootFiles: number };
  errors: LayoutIssue[];
  warnings: LayoutIssue[];
}

/** Base class for invalid input errors. `code` is stable and machine-readable. */
export declare class LayoutGuardError extends Error {
  code: string;
  constructor(message: string, options?: { code?: string; cause?: unknown });
}

export declare class ManifestError extends LayoutGuardError {}
export declare class RootError extends LayoutGuardError {}
export declare class GitError extends LayoutGuardError {}

export declare const DEFAULT_MANIFEST: string;

export declare function checkLayout(options?: CheckLayoutOptions): LayoutResult;
