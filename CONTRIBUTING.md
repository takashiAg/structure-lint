# Contributing to structure-lint

Thanks for taking the time to contribute. Bug reports, rule edge cases, documentation fixes, and compatibility reports are all useful.

AI-assisted contributions are welcome. You do not need to hide that AI helped; disclose it in the pull request and apply the same quality bar as any other change. If you are an AI agent, read [AGENTS.md](AGENTS.md) first.

## Before you start

- Search existing issues and pull requests.
- For a behavior change, open or comment on an issue first so the rule semantics can be agreed before implementation.
- Keep a pull request focused on one behavior change.
- Do not include secrets, tokens, or private repository names in issues or fixtures.

## Development setup

Requirements: Node.js 20 or newer and npm.

```sh
git clone https://github.com/takashiAg/structure-lint.git
cd structure-lint
npm install
npm test
npm run lint
npm run format:check
npm run check
```

Useful commands:

```sh
npm run test:watch   # Vitest watch mode
npm run coverage     # unit coverage, 80% thresholds
npm run format       # rewrite files with Prettier
npm run changeset    # describe a user-facing change
npm pack --dry-run   # inspect the published tarball
```

The package has no runtime framework. The main code lives in `src/`:

- `src/schema.js` validates config shape.
- `src/formats.js` reads YAML, JSON, JSONC, and JSON5.
- `src/rules.js` parses and matches gitignore-style rules.
- `src/config.js` discovers and merges nested config files.
- `src/scan.js` lists files with git or the filesystem.
- `src/index.js` runs the check and builds errors.

## Tests

- Add a test for every behavior change or bug fix.
- Prefer a small fixture over a mock; `test/helpers.js` creates temporary repositories.
- Keep unit tests for parsing and matching separate from integration-style checks.
- A bug fix should fail before the fix and pass after it.
- Do not lower the coverage thresholds to make a change pass.

## Config and rule changes

The config format is intentionally small. Before changing it:

- Keep one spelling per concept. Do not add aliases for existing keys.
- Preserve these semantics: default allow, a pattern denies, `!pattern` re-allows, last match wins.
- Document path behavior (`/`, `*`, `**`, nested configs) in both `README.md` and `README.ja.md`.
- Add migration errors for removed keys instead of silently ignoring them.
- Update the self-check config if the repository layout changes.

## Commits and pull requests

- Use a conventional commit subject, for example `fix: report the denied parent directory`.
- Explain the problem, the behavior change, and the tests in the pull request.
- Fill in the pull request template, including the AI-assistance line.
- CI must pass on Node 20, 22, 24, and 26.
- The maintainer merges pull requests; contributors do not merge their own.

## Release

Releases use Changesets. Add `npm run changeset` to a pull request; do not publish manually. The release workflow opens the Version Packages pull request and, once merged, creates the tag, GitHub Release, and GitHub Packages publication.

## License

By contributing, you agree that your contribution is licensed under the MIT License.
