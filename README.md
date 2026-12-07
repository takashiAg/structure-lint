# structure-lint

[![CI](https://github.com/takashiAg/structure-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/takashiAg/structure-lint/actions/workflows/ci.yml)

An allowlist-based guard for repository directory layout. Declare every directory your repository is allowed to contain, run the guard in CI, and any new directory fails the build until it is added to the manifest.

`structure-lint` is a small, dependency-free extraction of an internal architecture template's layout check. It knows nothing about pull request labels, reviewers, or a specific project structure: the manifest is the whole policy.

## Requirements

- Node.js 20 or newer.
- Git is optional. When the root is the top of a git worktree, the guard scans `git ls-files` (tracked plus untracked, minus gitignored). Otherwise it walks the filesystem.

## Install

```sh
npm install --save-dev @takashiag/structure-lint
```

## Quick start

Create `configs/directories.json`:

```json
{
  "directories": [
    "configs",
    "src",
    "src/layout",
    { "path": "test", "summary": "Node test runner suites", "dependsOn": ["src"] },
    "test/fixtures"
  ],
  "rootFiles": ["README.md", "LICENSE", "package.json", "package-lock.json", ".gitignore"],
  "deny": ["src/generated"],
  "openSubtrees": ["test/fixtures"],
  "exclude": []
}
```

Run the guard:

```sh
npx structure-lint check --manifest configs/directories.json --root .
```

Every directory in the working tree must be declared. New paths are reported at their highest undeclared ancestor, so one new subtree produces one error. Add the path to `directories` to allow it.

## CLI

```sh
structure-lint check [options]
structure-lint --help
structure-lint --version
```

Options:

- `--manifest <path>`: manifest path relative to the repository root. Default `configs/directories.json`.
- `--root <path>`: repository root. Defaults to the current git worktree, then the current directory.
- `--base <ref>`: git ref holding the previous manifest. Adds allowlist changes and "declared at" hints to stale warnings. Also read from `BASE_SHA`, `GITHUB_BASE_SHA`, `PR_BASE_SHA`, or `GITHUB_BASE_REF`.
- `--json`: print the full result as JSON. Errors and warnings are included in the object, not on stderr.
- `--quiet`: print only warnings and errors.
- `-h`, `--help`: show usage.
- `--version`: print the package version.

Exit codes:

- `0`: layout matches the manifest. Warnings are allowed.
- `1`: layout violations.
- `2`: invalid usage, unreadable manifest, or unusable repository root.

Example failure output:

```text
structure-lint
  root: /work/app
  manifest: configs/directories.json
  scan: git (128 files, 21 directories)
  declared: 24 directories, 6 root files

error: packages/billing: directory is not declared in configs/directories.json. Add a "directories" entry.

Layout check failed with 1 error(s). See configs/directories.json.
```

## Manifest

All paths are repository-relative POSIX paths. `./` prefixes and trailing slashes are normalized. Absolute paths, backslashes, `..` segments, duplicate entries, and unknown keys are rejected. `directories` and `rootFiles` are required; the other lists default to empty.

`directories` lists every directory that may exist. Each entry is either a string or an object with `path` plus optional `summary` and `dependsOn` metadata. `summary` and `dependsOn` are documentation only; the guard ignores them. Parent directories must be declared too, so `src/layout` requires an entry for `src` as well. A directory that is missing from the tree produces a stale-entry warning, not an error.

`rootFiles` lists files allowed directly under the repository root. Names must not contain `/`. Files inside declared directories are not restricted by this list.

`deny` is absolute. A denied path fails even when it is declared in `directories` and even when it is also listed in `exclude`. A manifest entry inside a denied path is itself an error.

`openSubtrees` allows unlimited growth below a declared root. The open root itself must still be declared (or be an existing directory), otherwise it is reported as undeclared. Descendants never need their own entries.

`exclude` skips a path entirely: undeclared directories inside it are ignored, declared entries inside it are not checked, and stale warnings are suppressed.

Ignored at any depth: `node_modules`, `dist`, `coverage`, `.git`, and `.worktrees`. Empty directories are ignored because the guard works from files: a directory exists when it contains at least one file.

## Library API

```js
import { checkLayout } from '@takashiag/structure-lint';

const result = checkLayout({
  root: process.cwd(),
  manifest: 'configs/directories.json',
  base: process.env.GITHUB_BASE_SHA,
});

if (!result.ok) {
  for (const issue of result.errors) {
    console.error(`${issue.code} ${issue.path}: ${issue.message}`);
  }
  process.exitCode = 1;
}
```

`checkLayout` accepts three optional fields: `root`, `manifest` (a path relative to `root`, or an inline manifest object), and `base` (a git ref). It returns a structured result and never throws for layout violations:

```js
{
  ok: false,
  root: '/work/app',
  manifest: { name: 'configs/directories.json', path: '/work/app/configs/directories.json' },
  base: { ref: 'origin/main', sha: 'abc123…', bootstrap: false, changes: { directories: { added: [], removed: [] }, rootFiles: { added: [], removed: [] } } },
  scan: { source: 'git', files: 128, directories: 21 },
  declared: { directories: 24, rootFiles: 6 },
  errors: [{ severity: 'error', code: 'DIRECTORY_UNDECLARED', path: 'packages/billing', message: '…' }],
  warnings: []
}
```

Invalid input throws typed errors. `ManifestError`, `RootError`, and `GitError` all extend `LayoutGuardError` and carry a stable `code` such as `MANIFEST_NOT_FOUND`, `MANIFEST_INVALID_JSON`, `ROOT_NOT_FOUND`, or `BASE_NOT_FOUND`.

## Renames and stale entries

Renames are not special-cased. The new path follows the normal rules: it needs a manifest entry unless it is inside an open subtree, and the old manifest entry becomes a stale warning. Stale entries never fail the build, so deleting a directory does not require editing the manifest in the same change.

When `base` is available, stale warnings gain a `since` field and a hint about renames, and `result.base.changes` reports which allowlist entries were added or removed relative to that commit. If the manifest did not exist at the base commit, `base.bootstrap` is `true` and the current manifest is treated as the initial baseline.

## CI

```yaml
name: Layout
on: [push, pull_request]
permissions:
  contents: read
jobs:
  layout:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npx --yes @takashiag/structure-lint@0.1 check --manifest configs/directories.json --root .
```

Pin the version you adopt. For pull requests, pass the base commit to get rename hints:

```yaml
- run: npx --yes @takashiag/structure-lint@0.1 check --manifest configs/directories.json --root . --base "${{ github.event.pull_request.base.sha }}"
```

## Limits

- Directory granularity only; file names inside a declared directory are not checked, except for root-level files.
- Literal path prefixes only. There are no globs, regexes, or per-directory file rules.
- In git mode, gitignored files are invisible. That is intentional: the guard checks the committed layout. The filesystem fallback sees untracked files but still skips the fixed ignored directories.
- Symlinked directories are not traversed.
- Empty directories cannot be represented and are never checked.
- `base` is informational. There is no approval label, reviewer gate, or exception mechanism; `deny` is the only hard override.
- No autofix. The error message points at the manifest you need to edit.
- ESM only, Node.js 20 or newer, zero runtime dependencies.

## Development

```sh
npm install
npm run lint
npm run format:check
npm run format
npm test
npm run check
npm pack --dry-run
```

`npm run lint` runs ESLint, `npm run format:check` verifies Prettier formatting (use `npm run format` to rewrite files), `npm test` runs the `node:test` suite, and `npm run check` runs the layout guard against this repository.

Releases are published from GitHub Actions with npm trusted publishing in the `npm` environment. See `.github/workflows/publish.yml`.

## License

MIT
