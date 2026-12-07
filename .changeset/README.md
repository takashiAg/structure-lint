# Changesets

Run `npm run changeset` to describe a user-facing change. Commit the generated markdown file with your pull request.

The release workflow opens a "Version Packages" pull request. Merging that pull request bumps the version, updates `CHANGELOG.md`, creates the tag, publishes to GitHub Packages, and creates a GitHub Release.

For a change that does not need a release entry, use an empty changeset:

```sh
npm run changeset -- --empty
```

The package is scoped to GitHub Packages. Public npm publishing is not enabled yet.
