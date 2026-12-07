# Monorepo example

Two packages with a root config and a nested config.

```sh
npx structure-lint check --root .
```

The root config allows the workspace boundaries. `apps/api/.structure-lint.yaml` adds the API's own layers; parent rules are evaluated first, then the nested config.
