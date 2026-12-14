# Cloudflare 開発環境の取り込み（2026-12-04）

## 結論

- `cloudflare/` を独立した Bun workspace として追加（frontend の外。デプロイ単位・ランタイムが別のため）。
- CLI は **`cf`（`cf@1.1.0`）**。設定は `cloudflare.config.ts`（`defineConfig(({ mode }) => ...)`）。
  Wrangler の設定ファイルは置かない。ログは `cf observability tail`、secret は `cf workers secrets`。
- `cf init` の Vite+ ツールチェーンは使わず、リポジトリの toolchain（oxlint / biome / tsrs / vitest）に揃えた。
- テストは `@cloudflare/vitest-plugin`（vitest 5）で workerd 上。
- 公式 Skill 13 本を `skills-lock.json` に追加（agents-sdk / cf-cli / cloudflare / cloudflare-app-bootstrap /
  durable-objects / frameworks-on-cloudflare / nextjs-on-cloudflare / sandbox-stable / turnstile-spin /
  workers-best-practices / workers-development / workers-profiling / wrangler）。

## 確認した事実（一次情報）

| 事実 | 出典 |
|---|---|
| `cf` は Node でのみ動く（Bun ランタイム非対応） | 実行して確認 |
| `cf dev` / `cf deploy` の mode は `--mode` を渡さないと `undefined` | 実行して確認 |
| `cf deploy` は id の無い binding を自動作成するが、id を config に書き戻さない | 実行して確認 |
| `cf d1 migrations apply` は **id のみ**受け付ける（名前・binding 名は不可）。`--local` でローカル | 実行して確認 |
| `cf d1 list --name` は部分一致。非 TTY では JSON の前に `result_info:` 行が出る | 実行して確認 |
| Durable Object の RPC で投げた例外は vitest の Unhandled Error になり exit 1 | 実行して確認 |
| Workers Free: CPU 10ms / subrequest 50。Paid: CPU 既定 30s・最大 5min / 10,000 | https://developers.cloudflare.com/workers/platform/limits/ |
| D1: 10GB/DB（Free 500MB）、DB 数 Paid 1,000,000（100,000 まで込み、超過 $0.10/月）、binding 約 5,000/Worker、クエリ 1,000/呼び出し（Free 50） | https://developers.cloudflare.com/d1/platform/limits/ |
| D1 は per-user / per-tenant の小さな DB への水平分割を前提に設計 | https://developers.cloudflare.com/d1/reference/faq/ |
| Workers for Platforms では User Worker ごとに専用 D1 を binding できる | https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/bindings/ |
| `ws` < 8.23.0 に脆弱性（GHSA-37g9-w4hg-h9qr）。@cloudflare/vite-plugin rc.9 が古い miniflare（beta）を固定 → `overrides` で 8.23.1 | `bun audit` |

## 設計判断

- **D1 は名前で管理**: 名前とローカル用 id を各 Worker の `package.json` の `cloudflare.d1` に置き、
  本番 id は `scripts/worker.ts` が名前で解決（無ければ作成）して `D1_DATABASE_ID` で渡す。
- **デプロイ順**: マイグレーション → コード。マイグレーションは追加のみ。
- **環境分離**: cf 公式の modes（Wrangler の `env.<NAME>` の後継）。1 アカウントに mode ごとの Worker / D1 / R2、
  `production` は素の名前・それ以外は `-<mode>`（`scripts/deploy-target.ts`）。
  出典: https://developers.cloudflare.com/cf/wrangler/reference/#environments-to-modes
- **テナントごとの DB**: SQLite-backed Durable Object を 1 テナント 1 つ（雛形 `workers/tenant`）。スキーマは
  コンストラクタの `blockConcurrencyWhile()` で `_sql_schema_migrations` を見て適用。
  出典: https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/（Per-entity storage /
  Initialize storage and run migrations in the constructor）、
  https://developers.cloudflare.com/durable-objects/best-practices/architecture-guidance/（"Tenants and users make good parents and per-entity databases"）
- **責務分担・テナントごとの DB**: `.claude/rules/platform.md`。

## 未決定

なし（2026-12-04、ユーザー指示「boilerplate なので公式のベストプラクティスで用意」により上記を既定とした）。
