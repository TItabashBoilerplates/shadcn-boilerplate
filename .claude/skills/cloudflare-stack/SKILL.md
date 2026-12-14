---
name: cloudflare-stack
description: "本リポジトリで Cloudflare（Workers / D1 / R2 / KV / Durable Objects / Agents SDK）を使うときの手順と配線。`cloudflare/workers/*` に Worker を足す・直す、Supabase を親アプリにして Cloudflare で子システムを作る（JWT/JWKS 検証・責務分担）、Cloudflare だけで速く安く出す、テナントごとに D1 を分ける（tenant per DB）、D1 のマイグレーション、cf CLI での dev / deploy、CI（deploy-cloudflare.yml）、「Worker を作って」「エッジで動かしたい」「D1」「Durable Objects」「エージェントを常駐させたい」「cf deploy」「子システム」と言われたら、公式の cloudflare / workers-best-practices / cf-cli Skill と合わせて最初に起動すること。"
---

# Cloudflare スタック（本リポジトリの配線）

公式 Skill（`cloudflare` / `workers-best-practices` / `cf-cli` / `durable-objects` / `agents-sdk` /
`workers-development`）は**Cloudflare 一般の正本**。本 Skill は**このリポジトリでの置き場所・コマンド・
Supabase との境界**だけを扱う。規約は `.claude/rules/platform.md`（分担）と
`.claude/rules/cloudflare.md`（`cloudflare/` の書き方）。

## 0. 最初に確認すること

1. `PROJECT.md` の **`platform`**（`supabase` / `cloudflare` / `supabase+cloudflare`）と
   **`cloudflare_plan`**、**`tenant_isolation`**。`TODO` ならユーザーに確認する。
2. `supabase+cloudflare` なら `PROJECT.md` の「責務分担」節。書いていない関心事は `platform.md` §2 の既定。
3. 作る Worker がどの雛形に近いか（§1）。

## 1. 雛形

| 雛形 | 使いどころ | 中身 |
|---|---|---|
| `cloudflare/workers/starter` | Cloudflare だけの API / 最小構成 | Hono + D1（keyset ページング）+ KV + R2 |
| `cloudflare/workers/supabase-child` | 親 = Supabase の子システム | Supabase JWT を JWKS で検証（`src/auth.ts`）+ 子専用の D1 |
| `cloudflare/workers/agent` | 状態を持つエージェント / WebSocket / 協調 | Agents SDK（`Agent` + `@callable`）on Durable Objects（SQLite） |

### 新しい Worker を足す手順

```bash
cp -R cloudflare/workers/<近い雛形> cloudflare/workers/<name>
# 1. package.json の name（@cloudflare-workers/<name>）を変える
# 2. cloudflare.config.ts の worker.name / D1 名を変える
# 3. D1 を持つなら package.json の "cloudflare.d1" を { name, localId: <新しい UUID> } にする
#    （localId はローカル専用。crypto.randomUUID() で作る）
# 4. .cloudflare/ と node_modules を消してから:
cd cloudflare && bun install          # setup:install-cloudflare も lockfile 変更で走る
test-cloudflare && type-check-cloudflare && lint-cloudflare
```

TDD はほかと同じ（`tdd.md`）。テストは workerd 上で走る（`cloudflare.md` §5）。

## 2. ローカル開発

```bash
dev-cloudflare <name>                 # ローカル D1 にマイグレーション → cf dev
migrate-cloudflare <name> --local     # マイグレーションだけ
cf d1 raw <localId> --sql "SELECT 1" --local   # Worker のディレクトリで
```

- ローカルの状態は `workers/<name>/.cloudflare/state`（gitignore 済み）。消せば初期化される。
- 子システムは `supabase-start` でローカルの Supabase を起動しておけば、`SUPABASE_URL` 未設定時に
  `http://127.0.0.1:54321` を使う（本番モードでは未設定ならビルドが止まる）。

## 3. 親（Supabase）と子（Cloudflare）の配線

```
[web (Vercel)] ── supabase.auth.getSession() の access_token ──▶ [child Worker]
                                                                 ├─ JWKS で検証（iss / aud=authenticated / role）
                                                                 ├─ sub = 利用者 ID
                                                                 └─ 子の D1 に読み書き
```

- フロント側は `@workspace/client-supabase` のセッションから access token を取り、
  `Authorization: Bearer` で Worker を呼ぶ。**Worker の URL は `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` の
  公開変数**（Doppler。`env-naming.md`）。
- **子から親のデータが要るときは、受け取った利用者本人の JWT で親の API（PostgREST / Edge Functions）を
  呼ぶ**。RLS がそのまま効く。`service_role` を子に置かない（`platform.md` §2.1）。
- CORS は Worker 側で許可するオリジンを明示する（`*` にしない）。

## 4. デプロイ

独自ドメインの取得とカスタムドメイン（`worker.domains`）への紐づけは `cloudflare-domain` Skill。

| 場面 | 経路 |
|---|---|
| PR | `deploy-cloudflare.yml` が全 Worker を `deploy-cloudflare <name> --mode production --dry-run`（資格情報不要） |
| main / staging / develop | 同ワークフローが `deploy-cloudflare <name> --mode <production\|staging\|dev>`: D1 を名前で解決（無ければ作成）→ マイグレーション → `cf build --mode` → `cf deploy --prebuilt` |
| ローカル | `deploy-cloudflare <name> --mode <mode> --dry-run` まで。実デプロイは CI に任せる |

環境は cf 公式の modes で分ける: 1 アカウントに mode ごとの Worker / D1 / R2（`production` は素の名前、
それ以外は `-<mode>`。`scripts/deploy-target.ts`）。

必要な値（`env-naming.md` に従う）:

| 名前 | 種類 | 置き場所 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | Doppler（`dev`/`stg`/`prd`）→ GitHub Actions へ sync |
| `CLOUDFLARE_ACCOUNT_ID` | 非機密の識別子 | repository の Actions variable（Terraform: `cloudflare_account_id`） |
| `SUPABASE_URL` | 公開値（子システムのみ） | GitHub Environment variable（`SUPABASE_PROJECT_REF` から CI が組み立てる） |

Worker の secret（外部 API キー等）は Doppler に置き、CI から `cf workers secrets` で渡す。

## 5. テナントごとの DB（`tenant_isolation: database`）

`platform.md` §4。**雛形 `cloudflare/workers/tenant`**（1 テナント = SQLite-backed Durable Object 1 つ）を使う。

1. 認証を持つ Worker（API）に service binding で `tenant` を付け、JWT のクレーム等から解決した
   テナント ID で `env.TENANT_DB.get(env.TENANT_DB.idFromName(tenantId))` を呼ぶ（URL / body の ID を信用しない）
2. テーブルの追加・変更は `src/index.ts` の `MIGRATIONS` の**末尾に追加**する（既存の要素は書き換えない）。
   各テナントは次のアクセス時にコンストラクタで最新化される
3. テナント台帳は管理 DB（`cloudflare` なら管理用 D1、`supabase+cloudflare` なら Supabase）に 1 つだけ
4. テナントが自分のコードを載せる要件なら Workers for Platforms（別契約）を検討する

## 6. よくある詰まり

| 症状 | 原因 / 対処 |
|---|---|
| `Expected a D1 database ID ... names are not accepted` | `cf d1 migrations apply` は id のみ。`migrate-cloudflare` を使う |
| `/notes` が `no such table` | ローカル D1 未マイグレーション。`dev-cloudflare` 経由で起動する |
| `@callable` で構文エラー | `vite.config.ts` / `vitest.config.ts` に `agents/vite`（default export）を入れる |
| `Cannot find package '@babel/plugin-proposal-decorators'` | `cloudflare/bunfig.toml` の `linker = "hoisted"` を外していないか |
| テストが通るのに `Errors 1 error` で落ちる | DO の RPC が例外を投げている。想定内の入力は戻り値で表す |
| 型チェックで `Cannot find namespace 'Cloudflare'` | `cf workers types` 未実行。`type-check-cloudflare` を使う |
