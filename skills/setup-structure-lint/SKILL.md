---
name: setup-structure-lint
description: 'Use when setting up structure-lint in a repository.'
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [structure-lint, repository, ci, layout, gitignore]
---

# Setup structure-lint

`.structure-lint` をリポジトリに導入し、ディレクトリ構成のルールを CI で検査する。

## When to Use

- リポジトリに構造チェックを入れたい
- `structure-lint` の設定ファイルを書きたい
- CI で新規ディレクトリや禁止パスを検出したい

## Install

GitHub Packages から入れる場合:

```sh
# .npmrc
@takashiag:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}

npm install --save-dev @takashiag/structure-lint
```

認証を増やしたくない場合は GitHub 依存:

```sh
npm install --save-dev "github:takashiAg/structure-lint#v0.1.0"
```

## Configure

設定ファイルは `.structure-lint.yaml`。`.yml` / `.jsonc` / `.json5` / `.json` も同じ `rules` で読める。設定はサブディレクトリにも置け、その配下に適用される。

`.gitignore` と同じ向き:

- パターンそのもの = 拒否
- `!pattern` = 許可
- 既定は許可
- 最後にマッチしたルールが勝つ

新規ディレクトリを全部止めたい場合は、先頭に `"*"` を置いてから `!` で許可する。

```yaml
# .structure-lint.yaml
rules:
  - '*' # すべて拒否
  - '!apps/'
  - '!apps/api/'
  - '!apps/api/src/'
  - '!apps/api/src/domain/**'
  - '!README.md'
  - '!package.json'

  # 最後に置くと domain/** より優先される
  - 'apps/api/src/domain/security/'
```

パターン:

- `*` は 1 セグメント
- `**` は配下全体
- 末尾 `/` はディレクトリのみ
- パスは設定ファイルのディレクトリからの相対

子設定の例:

```yaml
# apps/api/.structure-lint.yaml
rules:
  - '!src/'
  - '!src/new-feature/'
```

子のルールは親の後に評価される。親の拒否を許可に戻すときは `!` を使う。

## Run

```sh
npx structure-lint check --root .
```

- `--manifest <path>`: 自動探索せず 1 ファイルだけ使う
- `--json`: 結果を JSON で出す
- `--quiet`: 警告とエラーだけ出す
- 終了コード: `0` OK / `1` 違反 / `2` 設定・実行エラー

## CI

```yaml
- run: npm ci
- run: npx structure-lint check --root .
```

モノレポでは root の設定に `"*"` を置き、許可するディレクトリだけ `!` で開ける。設定ファイル自体を許可するのを忘れない。

## Rules

- 設定ファイルはコミットする
- 設定を変える PR は CODEOWNERS でレビューする
- `skip` のような除外キーはない。検査したくないパスは `!` で許可するか、設定を分ける
- 既存の `directories` / `rootFiles` / `deny` キーは旧形式。新しい `rules` に移行する
- `npx skills add` で配布するときは、この `skills/setup-structure-lint/SKILL.md` を更新する
