# structure-lint

[![CI](https://github.com/takashiAg/structure-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/takashiAg/structure-lint/actions/workflows/ci.yml)

リポジトリのディレクトリ構成を gitignore 方式で守るガードです。ルールを一度書いて CI で実行すれば、意図しないディレクトリが追加された時点でビルドを失敗させられます。

[English](README.md) | **日本語**

`structure-lint` は、社内のアーキテクチャテンプレートで使っていたレイアウトチェックを小さく切り出したツールです。プルリクエストのラベルやレビュアー、特定プロジェクトの構造には依存しません。設定ファイルがそのままポリシーです。

## なぜ作ったか

AI コーディングエージェントを毎日使っています。コードを書くのは速いのに、そのコードがどこに属するかは驚くほど分かっていません。「そのディレクトリじゃない」「そこじゃない」と毎回止めて指示し直すのがだるくなりました。レビューで同じ構造の指摘をするより、ルールを一度書いて CI / pre-push で早く止めた方がいい。

そこで、レビューの前に落ちる小さなチェックを作りました。すべてのファイルを監視したいわけではありません。リポジトリのディレクトリルールを明示して、人もエージェントも同じ答えをすぐ受け取れるようにするのが目的です。

## 誰のためか

- **structure-lint をリポジトリで使う人** — 小さく決定的なレイアウトチェックがほしい。
- **AI コーディングエージェントを使うチーム** — 生成された変更にも毎回同じ置き場所ルールを適用したい。
- **プラットフォーム / アーキテクチャ担当** — 複数リポジトリに 1 つのポリシーを適用したい。
- **OSS メンテナ** — レビューコメントの繰り返しではなく、レビューできるルールファイルがほしい。

## 解決する問題

AI エージェントは、動作するコードを書いても間違った場所に置くことがあります。`src/` の下に新しい層ができ、似た名前のディレクトリが増え、レビューが振る舞いではなく置き場所の議論になります。そして次のプルリクエストで同じ指摘を繰り返します。

`structure-lint` はその議論をコミットされたルールファイルに変えます。CI と pre-push で検査するので、レビュアーより先に作者が失敗を知ります。ディレクトリ単位、明示的なパターン、自動修正なし、隠れたポリシーなし。意図的に小さくしています。

## 他の lint との関係

`structure-lint` は既存の lint を置き換えません。見る問いが違います。

- **dependency-cruiser** は import グラフと依存方向を見ます。`structure-lint` は import を読みません。
- **ESLint** はコードの正しさとスタイルを見ます。`structure-lint` はコードを lint しません。
- **Prettier** はファイルを整形します。`structure-lint` は整形しません。
- **structure-lint** はディレクトリを置いてよい場所を見ます。組み合わせて、アーキテクチャレビューやコードレビューより前にレイアウトで落とすのが目的です。

ファイル名の検査はまだありません。現行リリースはディレクトリ単位のみです。詳しくは[制限](#制限)を参照してください。

## 最重要: 既定は「許可」

`structure-lint` は **deny-by-default の allowlist ではありません**。既定は **許可** です。ルールが空の設定は、すべてのディレクトリを許可します。`.gitignore` と同じ向きで、パターンに一致したパスを拒否し、`!pattern` で再許可します。

新しいディレクトリを止めたい場合は、明示的に opt-in してください。

```yaml
rules:
  - '*' # すべてのディレクトリを拒否
  - '!apps/' # 管理しているディレクトリだけ再許可
  - '!apps/api/'
  - '!apps/api/src/'
```

この設定では、`apps/web` や `apps/api/src/domain` は一致する `!` ルールを追加するまで失敗します。`rules: []` だけ書くと、すべて通ります。

## 動作環境

- Node.js 20 以上。
- Git は任意です。スキャンルートが git worktree のトップレベルなら `git ls-files`（追跡済み + 未追跡、gitignore 除外）を使います。それ以外はファイルシステムを走査します。

## インストール

パッケージは **GitHub Packages** で公開します。公開 npm ではありません。

`read:packages` 権限を持つ GitHub トークンで `.npmrc` を作成してください（プロジェクト直下または `~/.npmrc`）。

```ini
@takashiag:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

```sh
npm install --save-dev @takashiag/structure-lint
```

GitHub Actions では `setup-node` にレジストリ設定を任せられます。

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

git 依存でもインストールできます。こちらはレジストリ認証が不要です。

```sh
npm install --save-dev "github:takashiAg/structure-lint#v0.2.0"
# または
npm install --save-dev "git+https://github.com/takashiAg/structure-lint.git#v0.2.0"
```

公開 npm からの `npm install @takashiag/structure-lint` はまだ動きません。

## クイックスタート

リポジトリのルートに `.structure-lint.yaml` を作成します。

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

ガードを実行します。

```sh
npx structure-lint check --root .
```

スキャンルート配下のすべてのディレクトリが対象です。新しいパスは、拒否された最も上位のディレクトリで 1 件だけ報告されます。許可するには対応する `!` ルールを追加します。

## 例

- [`examples/basic`](examples/basic) — 1 パッケージ、1 設定。
- [`examples/monorepo`](examples/monorepo) — ルート設定 + API のネスト設定。
- [`examples/ci`](examples/ci) — Pull Request でガードを実行する workflow。

各例は README を持ち、`npx structure-lint check --root .` で確認できます。

## 設定スキーマ

スキーマは `rules` と、任意の `metadata` の 2 つです。

```yaml
rules:
  - 'pattern'
  - '!pattern'

metadata:
  apps:
    summary: 'アプリケーション'
    dependsOn:
      - packages/contracts
```

`rules` には文字列の配列を指定します。省略または `null` の場合は `rules: []` と同じ扱いで、TypeScript のインライン設定でも同様です。`metadata` は任意で、docs 生成専用です。guard は読みません。それ以外のキーは `CONFIG_UNKNOWN_KEY` で拒否されます。

ルールは一致したディレクトリを拒否します。先頭の `!` は再許可です。ルールは順番に評価され、**最後に一致したルールが勝ちます**。

### パターン構文

パターンは設定ファイルがあるディレクトリからの相対パスです。

| パターン       | 意味                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------ |
| `apps`         | 任意の深さにある `apps` という名前のディレクトリ。                                         |
| `apps/api`     | 設定ディレクトリ直下の `apps/api` に固定。                                                 |
| `apps/*`       | `apps` 直下の 1 階層だけ。`*` は `/` を跨ぎません。                                        |
| `apps/**`      | `apps` のすべての子孫（`apps` 自身は含まない）。                                           |
| `**/generated` | 任意の深さの `generated`。                                                                 |
| `a/**/b`       | `a/b`、`a/x/b`、`a/x/y/b` など。                                                           |
| `/apps`        | 設定ディレクトリ直下に固定。`vendor/apps` には一致しません。                               |
| `apps/`        | ディレクトリ限定。gitignore 互換のために受け付けます（ガードはディレクトリしか見ません）。 |
| `!apps/api/`   | 以前のルールで拒否されたパスを再許可。                                                     |

使えるワイルドカードは `*` と `**` だけです。それ以外の glob 構文（`?`、`[...]`、`{...}`）はリテラル扱いせず、`CONFIG_UNSUPPORTED_PATTERN` で拒否します。

パスは厳密な POSIX 形式です。空パターン、`./`、`..`、バックスラッシュ、絶対パス、`//`、前後の空白は拒否されます。

### 最後に一致したルールが勝つ

```yaml
rules:
  - 'apps/**' # サブツリー全体を拒否
  - '!apps/api/' # このディレクトリだけ再許可
```

`apps/api` には 2 番目のルールが最後に一致するので許可されます。`apps/api/src` には `apps/**` だけが一致するので拒否されたままです。ディレクトリを拒否するとその子孫も拒否されます。拒否されたディレクトリの中にある設定ファイルは、親がすでに除外されているため、自分自身を再許可できません。

### docs 用メタデータ

`metadata` は、設定ファイルからの相対パスをキーにして、任意の `summary` と `dependsOn` を持てます。docs 生成専用で、ルールはここから作りません。

```yaml
metadata:
  apps:
    summary: 'アプリケーション'
  apps/api:
    summary: 'tRPC API'
    dependsOn:
      - packages/contracts
```

パスは設定ファイルからの相対です。ネストした設定のメタデータは、`loadConfig()` / `checkLayout()` が返すときに設定ディレクトリを前置します。`./`、末尾スラッシュ、バックスラッシュ、`..` は使えません。

## ネストした設定

スキャンルート配下を走査し、ディレクトリごとに 1 つの設定を読みます。設定は親から子の順にマージされ、サブディレクトリの設定はそのサブツリーだけに適用されます。パターンはそのディレクトリからの相対パスです。

```text
.structure-lint.yaml          rules: ["*", "!apps/"]
apps/.structure-lint.yaml     rules: ["!api/"]
apps/api/.structure-lint.yaml rules: ["!src/"]
```

`apps/api/src` では、ルート、`apps`、`apps/api` の順に評価されます。子のルールは親の判断を再許可または拒否できます。

設定ファイルが支配するのは **そのディレクトリの中** であり、ディレクトリ自身ではありません。`apps/.structure-lint.yaml` は `apps/api` の有無を決められますが、`apps` 自身は親（またはルート設定）が決めます。

### ファイル名と優先順位

1 ディレクトリにつき 1 設定で、次の順位です。

1. `.structure-lint.yaml`
2. `.structure-lint.yml`
3. `.structure-lint.jsonc`
4. `.structure-lint.json5`
5. `.structure-lint.json`

同じディレクトリに複数ある場合は先頭のファイルを使い、無視したファイル名を `CONFIG_MULTIPLE_CANDIDATES` 警告で報告します。異なる形式をマージすることはありません。

5 形式はすべて同じスキーマです。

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

`.json` は厳密な JSON です。コメントと末尾カンマは拒否されます。`.jsonc` は両方を受け付けます。`.json5` はクォートなしキー、コメント、末尾カンマを受け付けます。`.yaml`/`.yml` は YAML です。

### 設定が見つからない場合

スキャンルート配下に設定が 1 つもない場合、`CONFIG_NOT_FOUND` で失敗し、対応ファイル名を表示します。サブディレクトリの設定だけでもチェックは開始しますが、そのサブツリー外は未チェックになるため `CONFIG_ROOT_MISSING` 警告を出します。リポジトリ全体を守るにはルートに設定を置いてください。

## 単一ファイルモード

`--manifest <path>` は自動探索を無効にし、指定した 1 ファイルだけを使います。パターンはそのファイルのディレクトリからの相対パスです。一時的なチェックや、通常と違う場所の設定に使えます。

```sh
structure-lint check --manifest configs/.structure-lint.yaml --root .
```

ファイルはスキャンルート内にある必要があり（`CONFIG_OUTSIDE_ROOT`）、5 形式のいずれかである必要があります（`CONFIG_UNSUPPORTED_FORMAT`）。このモードではネスト設定は無視されます。

ライブラリではインラインオブジェクトも渡せます。

```js
checkLayout({ root: process.cwd(), manifest: { rules: ['*', '!apps/'] } });
```

## CLI

```sh
structure-lint check [options]
structure-lint --help
structure-lint --version
```

オプション:

- `--manifest <path>`: 自動探索せず、指定した 1 ファイルだけをチェック。
- `--root <path>`: スキャンルート。既定は現在の git worktree、なければカレントディレクトリ。
- `--json`: 結果全体を JSON で出力。
- `--quiet`: 警告とエラーだけを出力。
- `-h`, `--help`: 使い方を表示。
- `--version`: パッケージのバージョンを表示。

終了コード:

- `0`: 拒否されたディレクトリなし（警告は許可）。
- `1`: 拒否されたディレクトリあり。
- `2`: 不正な引数、読み込めない/不正な設定、使用できないスキャンルート。

失敗例:

```text
structure-lint
  root: /work/app
  configs: 1 (.structure-lint.yaml)
  scan: git (128 files, 21 directories)
  rules: 8

error: apps/web: denied by rule "*" in .structure-lint.yaml. Add a later "!apps/web/" rule to .structure-lint.yaml to allow it.

Layout check failed with 1 error(s).
```

## ライブラリ API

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

`loadConfig` はツリーを走査せず設定を読み、リポジトリ相対の `metadata` を返します。`checkLayout` の引数:

- `root`（任意）: スキャンルート。
- `manifest`（任意）: `root` からの相対パス、またはインラインの `{ rules: [...] }`。省略すると自動探索します。

レイアウト違反では例外を投げず、構造化された結果を返します。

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

不正な入力は型付きエラーを投げます。`ConfigError`、`RootError`、`GitError` はすべて `LayoutGuardError` を継承し、`CONFIG_NOT_FOUND`、`CONFIG_LEGACY_KEY`、`CONFIG_INVALID_YAML`、`ROOT_NOT_FOUND`、`GIT_UNAVAILABLE` などの安定した `code` を持ちます。

## レシピ

### 新しいトップレベルディレクトリを止める

```yaml
rules:
  - '*'
  - '!apps/'
  - '!apps/api/'
  - '!apps/api/src/'
  - '!packages/'
  - '!scripts/'
```

許可するディレクトリごとに `!` ルールが必要です。新しいディレクトリは拒否されます。旧 allowlist スキーマに最も近い書き方です。

### 生成物をどこでも拒否する

```yaml
rules:
  - '**/generated/'
  - '**/dist/'
  - '**/coverage/'
```

`dist` と `coverage` はスキャナも任意の深さでスキップするため、これらのルールは主にドキュメント用です。`generated` はスキップされません。

### ディレクトリ配下の自由な成長を許可する

```yaml
rules:
  - '*'
  - '!apps/'
  - '!apps/api/'
  - '!apps/api/**'
```

`apps/api/**` は `apps/api` のすべての子孫を許可します。将来追加されるディレクトリも含みます。その配下を厳密に管理したい場合は「新しいトップレベルディレクトリを止める」レシピと併用しないでください。

### ネストしたポリシー

ルートの `.structure-lint.yaml`:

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

子の設定は `src` を再許可し、security スライスを拒否し、entities サブツリーを開放します。パターンは `apps/api` からの相対パスです。

## 旧スキーマからの移行

以前の allow/deny スキーマ（`allowDirectories`、`denyDirectories`、`allowRootFiles`、`allowRecursive`、`skip`、および古い別名 `directories`、`rootFiles`、`deny`、`openSubtrees`、`exclude`、`allowedFiles`）は `CONFIG_LEGACY_KEY` で拒否されます。互換モードはありません。設定を書き換えてください。

| 旧                                              | 新                                                                                             |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `directories` / `allowDirectories`              | `rules: ["*", "!dir/", ...]`（許可するディレクトリごとに `!`）                                 |
| `deny` / `denyDirectories`                      | `rules: ["path/"]`（パターンが拒否）                                                           |
| `openSubtrees` / `allowRecursive`               | `rules: ["!path/", "!path/**"]`                                                                |
| `exclude` / `skip`                              | 直接の相当物なし。既定が許可なので削除します。親ルールが拒否している場合は `!path/**` を追加。 |
| `rootFiles` / `allowRootFiles` / `allowedFiles` | ファイルはチェック対象外になりました。削除します。                                             |
| `--manifest configs/directories.json`           | `--manifest .structure-lint.yaml`（パターンはファイル相対）                                    |
| `--base <ref>`                                  | 削除。ルールはパターンなので allowlist の差分はありません。                                    |

注意すべき挙動の変更:

- パスは正規化されなくなりました。パス項目としての `./src` や `src/` は拒否されます。ルールの末尾 `/` はディレクトリ指定です。
- 旧既定マニフェスト `configs/directories.json` は自動で読まれません。ルートに `.structure-lint.yaml` を作るか、`--manifest` を渡してください。
- ファイルはチェック対象外です。評価されるのはディレクトリだけです。
- `deny` が無条件に勝つことはなくなりました。最後に一致したルールが勝ち、祖先ディレクトリが拒否されていなければ後続の `!` で再許可できます。
- サブディレクトリの設定はそのサブツリーだけを支配します。旧単一マニフェストはリポジトリ全体を支配していました。

最小の移行例:

```yaml
# 旧: allowlist マニフェスト
# 新: すべて拒否してから、旧エントリを再許可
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

git 依存でインストールする場合は `registry-url`/`scope` とトークンを省略できます。

## 制限

- ディレクトリ単位のみ。ファイルはチェックしません。ファイル名だけに一致するルールは効果がありません。
- リテラルなプレフィックスと `*`、`**` のみ。正規表現、文字クラス、ブレース展開はありません。
- git モードでは gitignore されたファイルは見えません。コミットされたレイアウトをチェックする意図です。ファイルシステムフォールバックは未追跡ファイルを見ますが、固定の無視ディレクトリはスキップします。
- シンボリックリンクのディレクトリは辿りません。
- 空のディレクトリは表現できず、チェックされません。
- 拒否されたディレクトリの中の設定は、そのディレクトリ自身を再許可できません。先に親を許可してください。
- 自動修正はありません。エラーメッセージが編集すべきルールと設定ファイルを示します。

任意の深さで無視: `node_modules`、`dist`、`coverage`、`.git`、`.worktrees`。

## 開発

Node.js 20 以上が必要です。`.nvmrc` は開発用の現行バージョン（26.14.0）を固定し、CI は 20 / 22 / 24 / 26 をテストします。

```sh
npm ci
npm test           # Vitest を 1 回実行
npm run test:watch # 変更を監視して再実行
npm run coverage   # v8 カバレッジ付きで実行（80% しきい値）
npm run lint       # ESLint
npm run format:check
npm run check      # このリポジトリ自身のレイアウト検査
npm run changeset  # ユーザー向け変更を記録
npm pack --dry-run
```

## リリース

リリースは [Changesets](https://github.com/changesets/changesets) で行います。

- Pull Request に `npm run changeset` で変更を追加します。
- リリース workflow が `main` に「Version Packages」Pull Request を作ります。
- それをマージすると、バージョン更新、`CHANGELOG.md` 更新、タグ作成、GitHub Packages への publish、GitHub Release 作成が行われます。
- 認証は `secrets.PACKAGES_TOKEN` があればそれを使い、なければ `secrets.GITHUB_TOKEN` を使います。
- 公開 npm への publish は意図的にまだ有効化していません。

## コントリビュート

AI 支援を含めて歓迎します。Issue や Pull Request を開くのに許可は要りません。

- 開発コマンドとレビューの期待値は [CONTRIBUTING.md](CONTRIBUTING.md) を読んでください。
- セキュリティ問題は公開 Issue ではなく [SECURITY.md](SECURITY.md) から報告してください。
- コミュニティの期待値は [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) にあります。
- Issue は bug / feature のテンプレートを使ってください。
- 変更は小さく。1 つの Pull Request に 1 つの振る舞い変更、テストと短い説明を付けてください。
- Pull Request の前に `npm test`、`npm run lint`、`npm run format:check`、`npm run check` を実行してください。
- AI が変更作成を手伝った場合は Pull Request に書いてください。品質基準は同じです。
- AI エージェントは先に [AGENTS.md](AGENTS.md) を読んでください。

ルールのエッジケース、分かりやすい失敗メッセージ、実リポジトリとの互換性修正が特に助かります。ここに置くべきか迷う変更は、先に Issue を開いてください。

## ライセンス

MIT
