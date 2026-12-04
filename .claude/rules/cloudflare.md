---
paths:
  - "cloudflare/**"
---

# Cloudflare Workers 規約（`cloudflare/`）

**どこに何を置くか（Supabase との分担）は `.claude/rules/platform.md` が先に効く。** 本ファイルは
`cloudflare/` の中の書き方を定める。実装前に `cloudflare-stack`（本リポジトリの手順）と、
該当する公式 Skill（`workers-best-practices` / `cf-cli` / `durable-objects` / `agents-sdk`）を起動する。

## 1. 構成

```
cloudflare/                      # 独立した Bun workspace（drizzle/ と同じ扱い。frontend の外）
├── package.json                 # 共通の devDependencies（cf / vite-plus / @cloudflare/vite-plugin / @cloudflare/vitest-plugin）
├── vite.config.ts               # lint / fmt（ルートの .oxlintrc.json / .oxfmtrc.json）と test.projects
├── tsconfig.base.json
├── scripts/worker.ts            # dev / migrate / deploy（D1 の名前 → id 解決）
├── scripts/deploy-target.ts     # mode（production / staging / dev）→ Worker / D1 / R2 の名前
└── workers/<name>/              # 1 Worker = 1 ディレクトリ
    ├── cloudflare.config.ts     # 正本の設定（wrangler.* は置かない）
    ├── package.json             # "cloudflare.d1" = { name, localId }（D1 を持つ場合）
    ├── src/  test/  migrations/
    └── vite.config.ts / vitest.config.ts
```

- 新しい Worker は既存の雛形（`starter` / `supabase-child` / `agent` / `tenant`）を**コピーして名前を変える**。
  `cf init` の出力をそのまま持ち込まない（`vite.config.ts` に独自の lint / fmt 設定を足すと
  repo 共通の `.oxlintrc.json` / `.oxfmtrc.json` から外れる）。ツールチェーン自体は repo も Vite+（`vp`）で、
  `cf build` / `cf dev` は workspace の `vite-plus` を検出して `vp build` / `vp dev` に委譲する。
  Worker の `vite.config.ts` / `vitest.config.ts` は `vite-plus` から `defineConfig` を import する。
- **frontend の workspace に Worker を置かない**（デプロイ単位・ランタイム・依存が別物）。

## 2. CLI は `cf`（Wrangler 設定ファイルは使わない）

| やること | コマンド（devenv script） |
|---|---|
| ローカル起動（ローカル D1 にマイグレーションを当ててから） | `dev-cloudflare <worker>` |
| D1 マイグレーション | `migrate-cloudflare <worker> --local` / `--mode <production\|staging\|dev>` |
| デプロイの確認 | `deploy-cloudflare <worker> --mode <mode> --dry-run`（実デプロイは CI: `deploy-cloudflare.yml`） |
| その他の cf コマンド | `cf <...>`（各 Worker のディレクトリで実行） |
| ログ / secret | `cf observability tail` / `cf workers secrets ...` |
| 品質 | `lint-cloudflare` / `format-cloudflare` / `type-check-cloudflare` / `test-cloudflare`（`ci-check` / `unit-test` に含まれる） |

- `cf` は **Node で動かす**（Bun ランタイム非対応。パッケージ管理は bun でよい）。
- `wrangler.toml` / `wrangler.jsonc` を作らない。Wrangler 由来のサンプルは `cloudflare.config.ts` の
  `bindings.*` / `exports.*` に読み替える（`cf-cli` Skill の reference）。

## 3. binding とリソース

- **環境は cf の `--mode` で分ける**（Wrangler の `env.<NAME>` の後継。公式の modes）。1 つのアカウントに
  mode ごとの Worker / D1 / R2 を置き、名前は `production` = 素の名前、それ以外 = `-<mode>`。
  名前は必ず `resourceName(base, mode)`（`scripts/deploy-target.ts`）で作る。mode を省略したデプロイはしない。
- **D1 は名前で管理する。** id を config に直書きしない。名前とローカル用 id は Worker の
  `package.json` の `"cloudflare.d1"` が正本で、デプロイ先の id は `scripts/worker.ts` が名前で解決
  （無ければ作成）して `D1_DATABASE_ID` で渡す。`cf d1 migrations apply` は id しか受け付けないため。
- KV / R2 は id を書かず `cf deploy` の自動作成に任せてよい。
- **公開値は `bindings.text()`、秘密は `bindings.secret()`**。秘密の値をコード・config・`.dev.vars` の
  コミットに入れない。ローカルは `.dev.vars`（gitignore 済み）、本番は Doppler → CI。
- `compatibilityDate` は Worker 作成日に固定し、上げるときは変更点を確認してから（黙って毎回上げない）。
- 生成型は `cf workers types`（`type-check-cloudflare` が先に実行する）。`Cloudflare.Env` を手で書かない。

## 4. D1

- マイグレーションは `migrations/NNNN_<name>.sql`。**追加のみ（後方互換）で書く**。デプロイは
  「マイグレーション → コード」の順で、適用中は古いコードが動いているため。
- 一覧は `list-pagination.md` に従う（keyset + 一意列の tiebreaker + 複合 index）。
- 日時は ISO 8601 の UTC 文字列で保存する（`datetime.md`。SQLite に timestamptz は無い）。
- 制約（`CHECK` / `NOT NULL` / `UNIQUE`）は DB 側に置く。

## 5. テスト（`@cloudflare/vitest-plugin`。workerd 上で走る）

- `cloudflareTest({ config: true })` で `cloudflare.config.ts` の binding がそのままテストに入る。
- D1 は各テストの前に `applyD1Migrations`、後に `reset()`（雛形の `test/apply-migrations.ts`）。
- **Workers の時計は I/O の間で進まない**。作成時刻の違いに依存するテストを書かない。
- Durable Object の RPC で**想定内の入力に例外を投げない**（workerd が未処理例外として報告し、
  テストが失敗扱いになる）。戻り値で表す。不変条件の違反だけを例外にする。
- 外部（Supabase の JWKS 等）は差し替え可能な引数にして、テストではローカルの鍵で検証する。

## 6. 禁止

- Worker に Supabase の `service_role` / secret key を置く。Postgres へ直接接続して書く（`platform.md` §2.1）
- 子システムで独自のログイン・ユーザー表を持つ（`supabase+cloudflare` の場合）
- `wrangler.*` 設定ファイルの追加、`cf init` が生成する lint / fmt 設定の持ち込み（repo 共通設定から外れる）
- D1 の id を config に直書きする / `deploy-cloudflare` 以外の経路でデプロイする
- 1 リクエストで D1 を全件取得する（`limit` 必須）
