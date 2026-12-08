# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Changesets](https://github.com/changesets/changesets) to prepare releases.

## 0.3.0

### Minor Changes

- f49cb1c: Add project governance files, runnable examples, Dependabot, and Changesets-based releases.
- 4b72468: Add optional documentation metadata (`summary`, `dependsOn`) to configs, expose it through `loadConfig()` and `checkLayout()`, and fix the Changesets release workflow inputs.

## 0.2.0

### Added

- Gitignore-style `rules` configuration with `!` re-allow rules.
- YAML, YML, JSON, JSONC, and JSON5 config support.
- Nested config discovery for monorepos.
- GitHub Packages tag/release publishing.
- Vitest unit and integration suite with coverage thresholds.

### Changed

- The default is allow; use `*` followed by `!` rules for an allowlist.
- Old `directories` / `rootFiles` / `deny` keys now produce a migration error.
- Documentation is available in English and Japanese.

## 0.1.0

- Initial public extraction of the internal layout guard.
