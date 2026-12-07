# AGENTS.md

This file is the single source of instructions for AI coding agents working in this repository. Read it before changing code. Human contributors should read [CONTRIBUTING.md](CONTRIBUTING.md).

## What this repository is

`structure-lint` is a small, dependency-light CLI and library that checks a repository's directory layout against a gitignore-style rule file.

- The default is **allow**.
- A pattern **denies** a match.
- `!pattern` **re-allows** a match.
- The last matching rule wins.
- Nested `.structure-lint.*` files apply to their own directory subtree.

Read [README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md) before working.

## Required checks

Run these before opening a pull request:

```sh
npm test
npm run lint
npm run format:check
npm run check
npm pack --dry-run
```

Do not lower coverage thresholds, skip tests, or bypass hooks to make a change pass. Fix the cause.

## Layout rules for this repository

The repository checks itself with `.structure-lint.yaml`. If you add a directory, add a matching `!path/` rule to that file and explain why. Do not add a directory and leave the self-check failing.

Use the existing structure:

- `src/` — implementation
- `test/` — Vitest suites and fixtures helpers
- `bin/` — CLI entry point
- `skills/` — agent skills
- `examples/` — runnable layout examples
- `.changeset/` — release notes
- `.github/` — workflows and contribution templates

Do not create new top-level directories without a maintainer decision.

## Changing behavior

- Preserve the rule semantics above.
- Add a failing test first for a bug fix.
- Update both `README.md` and `README.ja.md` when user-facing behavior changes.
- Add migration errors for removed config keys; do not silently ignore old config.
- Keep the package dependency-light.

## Scope

Do not publish to npm or GitHub Packages, create tags, or change release settings unless the maintainer explicitly asks. Releases are prepared with `npm run changeset`; the release workflow handles tags and publication.

## AI-assisted work

AI-assisted contributions are allowed. Disclose that AI helped in the pull request. You are responsible for the result: tests, docs, and a focused diff.
