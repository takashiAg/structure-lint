# structure-lint

[![CI](https://github.com/takashiAg/structure-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/takashiAg/structure-lint/actions/workflows/ci.yml)

Gitignore-style guard for repository directory layout. Write rules once, run the guard in CI, and a directory that does not match the intended structure fails the build.

**English** | [日本語](README.ja.md)

`structure-lint` is a small, dependency-light tool extracted from an internal architecture template's layout check. It knows nothing about pull request labels, reviewers, or a specific project structure: the config is the whole policy.

## Why I built this

I use AI coding agents every day. They are fast at writing code, and surprisingly bad at knowing where that code belongs. I kept stopping to say "not that directory" and "that belongs somewhere else" on change after change. Pointing out the same structural mistake in review was slower than writing the rule once.

So I wrote a small check that fails before review: in CI and in a pre-push hook. The goal is not to police every file. It is to make the repository's directory rules explicit, so people and agents get the same answer immediately.

## Who this is for

- **People using structure-lint in a repository** who want a small, deterministic layout check.
- **Teams using AI coding agents** that need the same placement rules on every generated change.
- **Platform and architecture teams** that want one policy for many repositories.
- **OSS maintainers** who want a reviewable rule file instead of repeated review comments.

## The problem it solves

An AI agent can produce code that works and still put it in the wrong place. A new layer appears under `src/`, a feature gets a second directory with a slightly different name, and the review turns into a discussion about placement rather than behavior. The same correction is then repeated on the next pull request.

`structure-lint` turns that discussion into a committed rule file. The rule is checked in CI and in a pre-push hook, so the author sees the failure before a reviewer does. It is deliberately small: directory granularity, explicit patterns, no autofix, no hidden policy.

## Works with your other linters

`structure-lint` does not replace the linters you already use. It checks a different question.

- **dependency-cruiser** checks the import graph and dependency direction. `structure-lint` does not read imports.
- **ESLint** checks code correctness and style. `structure-lint` does not lint code.
- **Prettier** formats files. `structure-lint` does not format.
- **structure-lint** checks where directories are allowed to exist. Use it with the others so layout fails fast, before architecture and code review.

File naming is not checked yet. The current release is directory granularity only; see [Limits](#limits).

## The important default: allow

`structure-lint` is **not** a deny-by-default allowlist. The default is **allow**. A config with no rules accepts every directory. That is the same direction as `.gitignore`: a pattern denies a match, and `!pattern` re-allows it.

To stop new directories, opt in explicitly:

```yaml
rules:
  - '*' # deny every directory
  - '!apps/' # then re-allow the directories you own
  - '!apps/api/'
  - '!apps/api/src/'
```

With that config, `apps/web` or `apps/api/src/domain` fails the check until a matching `!` rule is added. If you only write `rules: []`, everything passes.

## Requirements

- Node.js 20 or newer.
- Git is optional. When the scan root is the top of a git worktree, the guard scans `git ls-files` (tracked plus untracked, minus gitignored). Otherwise it walks the filesystem.

## Install

The package is published to **GitHub Packages**, not to public npm yet.

Create an `.npmrc` in the project (or in `~/.npmrc`) and authenticate with a GitHub token that has `read:packages`:

```ini
@takashiag:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

```sh
npm install --save-dev @takashiag/structure-lint
```

In GitHub Actions, `setup-node` can write the registry line for you:

```yaml
permissions:
  contents: read
  packages: read

steps:
  - uses: actions/checkout@v4
  - uses: actions/setup-node@v4
    with:
      node-version: 24
      registry-url: https://npm.pkg.github.com
      scope: '@takashiag'
  - run: npm ci
    env:
      NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

A git dependency also works and needs no registry auth:

```sh
npm install --save-dev "github:takashiAg/structure-lint#v0.2.0"
# or
npm install --save-dev "git+https://github.com/takashiAg/structure-lint.git#v0.2.0"
```

Do not expect `npm install @takashiag/structure-lint` from the public registry to work yet.

## Quick start

Create `.structure-lint.yaml` at the repository root:

```yaml
rules:
  - '*'
  - '!apps/'
  - '!apps/api/'
  - '!apps/api/src/'
  - '!apps/web/'
  - '!packages/'
  - '!scripts/'
  - '!test/'
```

Run the guard:

```sh
npx structure-lint check --root .
```

Every directory in the scan root is checked. New paths are reported at their highest denied ancestor, so one new subtree produces one error. Add the matching `!` rule to allow it.

## Examples

- [`examples/basic`](examples/basic) — one package, one config.
- [`examples/monorepo`](examples/monorepo) — root config plus a nested API config.
- [`examples/ci`](examples/ci) — a pull request workflow that runs the guard.

Each example has its own README and can be checked with `npx structure-lint check --root .`.

## Config schema

The schema has two keys: `rules` and optional `metadata`.

```yaml
rules:
  - 'pattern'
  - '!pattern'

metadata:
  apps:
    summary: 'Applications'
    dependsOn:
      - packages/contracts
```

Supply `rules` as an array of strings, or omit it. An omitted or null `rules` list is treated like `rules: []`, including in an inline TypeScript manifest. `metadata` is optional; it is documentation only and the guard ignores it. Any other key is rejected with `CONFIG_UNKNOWN_KEY`.

A rule denies a matching directory. A leading `!` re-allows it. Rules are evaluated in order and the **last matching rule wins**.

### Pattern syntax

Patterns are relative to the directory containing the config file.

| Pattern        | Meaning                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------- |
| `apps`         | A directory named `apps` at any depth.                                                          |
| `apps/api`     | Exactly `apps/api`, anchored to the config directory.                                           |
| `apps/*`       | One directory directly under `apps`; `*` never crosses `/`.                                     |
| `apps/**`      | Every descendant of `apps` (not `apps` itself).                                                 |
| `**/generated` | A directory named `generated` at any depth.                                                     |
| `a/**/b`       | `a/b`, `a/x/b`, `a/x/y/b`, ...                                                                  |
| `/apps`        | Anchored to the config directory; does not match `vendor/apps`.                                 |
| `apps/`        | Directory-only. Accepted for gitignore compatibility; the guard only checks directories anyway. |
| `!apps/api/`   | Re-allow a path denied by an earlier rule.                                                      |

Supported wildcards are `*` and `**`. Other glob syntax (`?`, `[...]`, `{...}`) is rejected with `CONFIG_UNSUPPORTED_PATTERN` rather than treated as a literal.

Paths are strict POSIX. Empty patterns, `./`, `..`, backslashes, absolute paths, `//`, and leading/trailing whitespace are rejected.

### Last match wins

```yaml
rules:
  - 'apps/**' # deny the whole subtree
  - '!apps/api/' # but allow this one directory
```

For `apps/api`, the second rule matches last and allows it. For `apps/api/src`, only `apps/**` matches, so it stays denied. Denying a directory also denies its descendants; a config inside a denied directory cannot re-include itself, because the parent is already excluded.

### Documentation metadata

`metadata` maps a config-relative directory to an optional `summary` and `dependsOn` list. It is documentation only; no rule is derived from it.

```yaml
metadata:
  apps:
    summary: 'Applications'
  apps/api:
    summary: 'tRPC API'
    dependsOn:
      - packages/contracts
```

Paths are relative to the config file. Nested metadata is prefixed by the config's directory when `loadConfig()` or `checkLayout()` returns it. Metadata paths must not use `./`, a trailing slash, backslashes, or `..`.

## Nested configs

Discovery walks the scan root and loads one config per directory. Configs are merged parent-first; a config in a subdirectory applies only to its own subtree, and its patterns are relative to that directory.

```text
.structure-lint.yaml          rules: ["*", "!apps/"]
apps/.structure-lint.yaml     rules: ["!api/"]
apps/api/.structure-lint.yaml rules: ["!src/"]
```

For `apps/api/src`, the evaluator applies the root rules, then `apps` rules, then `apps/api` rules, in that order. A child rule can therefore re-allow or deny something its parent decided.

A config file governs paths **inside** its directory, not the directory itself. `apps/.structure-lint.yaml` can decide whether `apps/api` exists, but `apps` itself is controlled by its parent (or the root config).

### File names and precedence

One config per directory, in this order:

1. `.structure-lint.yaml`
2. `.structure-lint.yml`
3. `.structure-lint.jsonc`
4. `.structure-lint.json5`
5. `.structure-lint.json`

If several candidates exist in one directory, the first is used and a `CONFIG_MULTIPLE_CANDIDATES` warning names the ignored files. Formats are never merged.

All five formats share the same schema:

```jsonc
// .structure-lint.jsonc
{
  "rules": ["*", "!apps/", "!apps/**"],
}
```

```json5
// .structure-lint.json5
{
  rules: ['*', '!apps/', '!apps/**'],
}
```

`.json` is strict JSON: comments and trailing commas are rejected. `.jsonc` accepts both. `.json5` accepts unquoted keys, comments, and trailing commas. `.yaml`/`.yml` use YAML.

### No config found

If discovery finds no config under the scan root, the check fails with `CONFIG_NOT_FOUND` and lists the supported file names. A config in a subdirectory is enough to start the check, but a `CONFIG_ROOT_MISSING` warning is emitted because paths outside that subtree are unchecked. Put a config at the root for a repository-wide policy.

## Single-file mode

`--manifest <path>` disables discovery and uses exactly one config file. Patterns are relative to that file's directory. This is useful for a one-off check or for a config stored outside the usual root name.

```sh
structure-lint check --manifest configs/.structure-lint.yaml --root .
```

The file must live inside the scan root (`CONFIG_OUTSIDE_ROOT` otherwise) and must use one of the five supported extensions (`CONFIG_UNSUPPORTED_FORMAT` otherwise). Nested configs are ignored in this mode.

The library also accepts an inline object:

```js
checkLayout({ root: process.cwd(), manifest: { rules: ['*', '!apps/'] } });
```

## CLI

```sh
structure-lint check [options]
structure-lint --help
structure-lint --version
```

Options:

- `--manifest <path>`: check exactly one config file instead of discovering nested configs.
- `--root <path>`: scan root. Defaults to the current git worktree, then the current directory.
- `--json`: print the full result as JSON.
- `--quiet`: print only warnings and errors.
- `-h`, `--help`: show usage.
- `--version`: print the package version.

Exit codes:

- `0`: no denied directories. Warnings are allowed.
- `1`: at least one directory is denied.
- `2`: invalid usage, unreadable/invalid config, or unusable scan root.

Example failure:

```text
structure-lint
  root: /work/app
  configs: 1 (.structure-lint.yaml)
  scan: git (128 files, 21 directories)
  rules: 8

error: apps/web: denied by rule "*" in .structure-lint.yaml. Add a later "!apps/web/" rule to .structure-lint.yaml to allow it.

Layout check failed with 1 error(s).
```

## Library API

```js
import { checkLayout, loadConfig } from '@takashiag/structure-lint';

const { metadata } = loadConfig({ root: process.cwd() });

const result = checkLayout({ root: process.cwd() });

if (!result.ok) {
  for (const issue of result.errors) {
    console.error(`${issue.code} ${issue.path}: ${issue.message}`);
  }
  process.exitCode = 1;
}
```

`loadConfig` reads config without scanning the tree and returns repository-relative `metadata` entries. `checkLayout` accepts:

- `root` (optional): scan root.
- `manifest` (optional): a path relative to `root`, or an inline `{ rules: [...] }` object. Omit it to enable discovery.

It returns a structured result and never throws for layout violations:

```js
{
  ok: false,
  root: '/work/app',
  config: { name: '.structure-lint.yaml', dir: '', path: '/work/app/.structure-lint.yaml' },
  configs: [
    { name: '.structure-lint.yaml', dir: '', format: 'yaml', rules: 8 },
    { name: 'apps/.structure-lint.yaml', dir: 'apps', format: 'yaml', rules: 2 }
  ],
  scan: { source: 'git', files: 128, directories: 21 },
  rules: { count: 10 },
  errors: [
    {
      severity: 'error',
      code: 'DIRECTORY_DENIED',
      path: 'apps/web',
      rule: '*',
      config: '.structure-lint.yaml',
      message: '…'
    }
  ],
  warnings: []
}
```

Invalid input throws typed errors. `ConfigError`, `RootError`, and `GitError` all extend `LayoutGuardError` and carry a stable `code` such as `CONFIG_NOT_FOUND`, `CONFIG_LEGACY_KEY`, `CONFIG_INVALID_YAML`, `ROOT_NOT_FOUND`, or `GIT_UNAVAILABLE`.

## Recipes

### Stop new top-level directories

```yaml
rules:
  - '*'
  - '!apps/'
  - '!apps/api/'
  - '!apps/api/src/'
  - '!packages/'
  - '!scripts/'
```

Every allowed directory needs its own `!` rule. New directories are denied. This is the closest equivalent to the old allowlist schema.

### Deny generated output anywhere

```yaml
rules:
  - '**/generated/'
  - '**/dist/'
  - '**/coverage/'
```

`dist` and `coverage` are also skipped by the scanner at any depth, so these rules are mostly documentation; `generated` is not skipped.

### Allow arbitrary growth below a directory

```yaml
rules:
  - '*'
  - '!apps/'
  - '!apps/api/'
  - '!apps/api/**'
```

`apps/api/**` allows every descendant of `apps/api`, including future directories. Do not combine this with the "stop new directories" recipe if you want strict control below that point.

### Nested policy

Root `.structure-lint.yaml`:

```yaml
rules:
  - '*'
  - '!apps/'
```

`apps/api/.structure-lint.yaml`:

```yaml
rules:
  - '!src/'
  - 'src/domain/security/'
  - '!src/domain/entities/'
  - '!src/domain/entities/**'
```

The child config re-allows `src`, denies the security slice, and opens the entities subtree. Patterns are relative to `apps/api`.

## Migration from the old schema

The previous allow/deny schema (`allowDirectories`, `denyDirectories`, `allowRootFiles`, `allowRecursive`, `skip`, and the older aliases `directories`, `rootFiles`, `deny`, `openSubtrees`, `exclude`, `allowedFiles`) is rejected with `CONFIG_LEGACY_KEY`. There is no compatibility mode: rename or rewrite the config.

| Old                                             | New                                                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `directories` / `allowDirectories`              | `rules: ["*", "!dir/", ...]` (one `!` per allowed directory)                                                         |
| `deny` / `denyDirectories`                      | `rules: ["path/"]` (a pattern denies)                                                                                |
| `openSubtrees` / `allowRecursive`               | `rules: ["!path/", "!path/**"]`                                                                                      |
| `exclude` / `skip`                              | No direct equivalent; the default is allow. Remove the entries. If a parent rule denies the subtree, add `!path/**`. |
| `rootFiles` / `allowRootFiles` / `allowedFiles` | Files are no longer checked. Remove the entries.                                                                     |
| `--manifest configs/directories.json`           | `--manifest .structure-lint.yaml` (patterns relative to the file)                                                    |
| `--base <ref>`                                  | Removed. Rules are patterns, so there is no allowlist diff to report.                                                |

Behavior changes to account for:

- Paths are no longer normalized. `./src` and `src/` are rejected as path entries; in rules, a trailing `/` is a directory marker.
- The old default manifest `configs/directories.json` is no longer read automatically. Create `.structure-lint.yaml` at the root, or pass `--manifest`.
- Files are not part of the check anymore. Only directories are evaluated.
- `deny` no longer wins unconditionally; the last matching rule wins, and a later `!` can re-allow a path (unless an ancestor directory is already denied).
- A config in a subdirectory now governs only that subtree. The old single manifest governed the whole repository.

Minimal migration:

```yaml
# before: allowlist manifest
# after: deny everything, then re-allow the old entries
rules:
  - '*'
  - '!apps/'
  - '!apps/api/'
  - '!apps/web/'
  - '!src/'
  - '!test/'
```

## CI

```yaml
name: Layout
on: [push, pull_request]

permissions:
  contents: read
  packages: read

jobs:
  layout:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          registry-url: https://npm.pkg.github.com
          scope: '@takashiag'
      - run: npm ci
        env:
          NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - run: npx structure-lint check --root .
```

If you install through a git dependency, omit `registry-url`/`scope` and the token.

## Limits

- Directory granularity only. Files are not checked; a rule that matches only file names has no effect.
- Literal prefixes with `*` and `**` only. No regex, character classes, or brace expansion.
- In git mode, gitignored files are invisible. That is intentional: the guard checks the committed layout. The filesystem fallback sees untracked files but still skips the fixed ignored directories.
- Symlinked directories are not traversed.
- Empty directories cannot be represented and are never checked.
- A denied directory cannot be re-included by a config inside it; allow the parent first.
- No autofix. The error message points at the rule and config file you need to edit.

Ignored at any depth: `node_modules`, `dist`, `coverage`, `.git`, and `.worktrees`.

## Development

Requires Node.js 20 or newer. `.nvmrc` pins the current development version (26.14.0); CI still tests 20, 22, 24, and 26.

```sh
npm ci
npm test           # run the Vitest suite once
npm run test:watch # re-run tests on change
npm run coverage   # Vitest with v8 coverage (80% thresholds)
npm run lint       # ESLint
npm run format:check
npm run check      # check this repository's own layout
npm run changeset  # describe a user-facing change
npm pack --dry-run
```

## Release

Releases use [Changesets](https://github.com/changesets/changesets):

- Add a changeset to a pull request with `npm run changeset`.
- The release workflow opens a "Version Packages" pull request on `main`.
- Merging that pull request bumps the version, updates `CHANGELOG.md`, creates the tag, publishes to GitHub Packages, and creates a GitHub Release.
- Authentication uses `secrets.PACKAGES_TOKEN` when set, otherwise `secrets.GITHUB_TOKEN`.
- Publishing to public npm is intentionally not enabled yet.

## Contributing

Contributions are welcome, including AI-assisted contributions. You do not need permission to open an issue or a pull request.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for the development commands and review expectations.
- Report security issues through [SECURITY.md](SECURITY.md), not a public issue.
- Community expectations are in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Use the bug or feature issue template when you open an issue.
- Keep the scope small: one behavior change per pull request, with tests and a short explanation.
- Run `npm test`, `npm run lint`, `npm run format:check`, and `npm run check` before opening a pull request.
- If AI helped write the change, say so in the pull request. The same quality bar applies.
- If you are an AI agent, read [AGENTS.md](AGENTS.md) first.

The best contributions are rule edge cases, clear failure messages, and compatibility fixes for real repositories. If you are unsure whether a change belongs here, open an issue first.

## License

MIT
