# cloudflare/ — Cloudflare Workers

`PROJECT.md` の `platform` が `cloudflare` / `supabase+cloudflare` のときに使う。
どこに何を置くか（Supabase / Vercel との分担）は [`.claude/rules/platform.md`](../.claude/rules/platform.md)、
書き方は [`.claude/rules/cloudflare.md`](../.claude/rules/cloudflare.md)、手順は
[`.claude/skills/cloudflare-stack/`](../.claude/skills/cloudflare-stack/SKILL.md)。

## 構成

| パス | 内容 |
|---|---|
| `workers/starter` | Cloudflare だけの最小 API。Hono + D1（keyset ページング）+ KV + R2 |
| `workers/supabase-child` | 親 = Supabase の子システム。Supabase の JWT を JWKS で検証し、子専用の D1 を持つ |
| `workers/agent` | Agents SDK（Durable Objects + SQLite）。状態を持つエージェント / WebSocket |
| `workers/tenant` | テナントごとの DB。1 テナント = SQLite-backed Durable Object 1 つ（service binding の RPC で使う） |
| `scripts/worker.ts` | dev / migrate / deploy。D1 を名前で管理し、名前 → id を解決する |
| `scripts/deploy-target.ts` | mode（production / staging / dev）→ Worker / D1 / R2 の名前 |

独立した Bun workspace（frontend の外。`drizzle/` と同じ扱い）。CLI は **`cf`**（Wrangler 設定ファイルは置かない）。

## コマンド（devenv shell 内）

```bash
dev-cloudflare starter                 # ローカル D1 にマイグレーション → cf dev
migrate-cloudflare starter --local     # マイグレーションだけ
deploy-cloudflare starter --mode staging --dry-run   # build と deploy の確認（資格情報不要）
cf <...>                               # cf CLI（Worker のディレクトリで）

test-cloudflare / type-check-cloudflare / lint-cloudflare / format-cloudflare
# unit-test と ci-check にも含まれる
```

## デプロイ

`.github/workflows/deploy-cloudflare.yml`: PR は全 Worker の dry-run、`main` / `staging` / `develop` への
push でそれぞれ `--mode production` / `staging` / `dev` にデプロイ（D1 を名前で解決・無ければ作成 →
マイグレーション → build → deploy）。環境は cf 公式の modes で分ける: 1 アカウントに mode ごとの Worker / D1 / R2
（`production` は素の名前、それ以外は `-<mode>`）。

| 値 | 置き場所 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Doppler（`dev` / `stg` / `prd`）→ GitHub Actions secret へ sync |
| `CLOUDFLARE_ACCOUNT_ID` | Terraform（tfvars の `cloudflare_account_id`）→ repository の Actions variable |
| `SUPABASE_URL`（子システムのみ） | CI が `vars.SUPABASE_PROJECT_REF` から組み立てる |
