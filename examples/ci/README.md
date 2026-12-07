# CI example

A pull request workflow that installs the package from GitHub Packages and runs the layout guard.

Create a `NODE_AUTH_TOKEN`/`GITHUB_TOKEN` with `read:packages`, or switch the install step to the git dependency shown below.

```yaml
- run: npm install --no-save "github:takashiAg/structure-lint#v0.2.0"
- run: npx structure-lint check --root .
```

The guard only needs the config and the repository tree; it does not need the application's build output.
