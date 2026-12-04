# Platform Policy（Supabase / Cloudflare / Vercel の責務分担）

**CRITICAL / NON-NEGOTIABLE**: バックエンドの置き場は **`PROJECT.md` の `platform`** で決まる。
実装・設計の前に必ず読み、**関心事（認証・主データ・ファイル・ジョブ…）ごとに持ち主を 1 つに決めて**
から書く。**同じ関心事を 2 つのプラットフォームに持たせない**（例: Supabase Auth と Better Auth の併用、
Supabase Storage と R2 に同じ種類のファイルを分散）。混ざった構成は後から分離できない。

`platform` が `TODO` / 不明なら**推測せずユーザーに確認**する（`.claude/rules/design-research.md` §3）。

---

## 1. `platform` ごとの振る舞い

| `platform` | 狙い | 効く規約 |
|---|---|---|
| `supabase` | Postgres + RLS + Auth を中心にした標準構成 | `supabase-first.md`（判断順: supabase-js → Edge Functions → backend-py）。`cloudflare/` は使わない |
| `cloudflare` | **とにかく速く・安くリリースする**。全部を Cloudflare に載せ、管理対象を最小にする | `cloudflare.md`。§3 の構成。`supabase/` / `drizzle/` / `backend-py/` は使わない |
| `supabase+cloudflare` | **親アプリ = Supabase、子システム = Cloudflare**。親が認証と主データを持ち、子は境界の外で独立して動く | §2 の表 + `supabase-first.md`（親側）+ `cloudflare.md`（子側） |

使わない側のディレクトリ（`cloudflare/` や `supabase/functions/` 等）は**消さなくてよいが、
コードを足さない**。使わない側に機能を書き始めたら、それは `platform` の変更なのでユーザーに確認する。

---

## 2. `supabase+cloudflare` の責務分担（既定。外すなら `PROJECT.md` に記録）

**原則: 親（Supabase）は「誰が・何を持っているか」の正本。子（Cloudflare）は親の正本を読まずに
動ける単位で切る。子は親の DB に書かない。**

| 関心事 | 持ち主 | 置き場所 / 手段 | 持たない側 |
|---|---|---|---|
| Web フロント（Next.js） | **Vercel** | `frontend/apps/web`（`vercel-deploy`） | Cloudflare に Next.js を二重に置かない |
| 認証・ユーザー・セッション | **Supabase Auth** | `@supabase/ssr` / `auth.md` | 子は**ログイン画面もユーザー表も持たない**。JWT を検証するだけ |
| 主データ（課金・組織・権限・ユーザーが編集する業務データ） | **Supabase Postgres** | Drizzle + RLS | D1 に同じエンティティの複製を持たない |
| 子システムのデータ（子だけが読み書きする状態） | **Cloudflare D1 / Durable Objects** | `cloudflare/workers/<name>/migrations` | 親の Postgres に子の内部状態を置かない |
| ユーザーがアップロードするファイル | **Supabase Storage** | `storage-images.md`（transform 必須） | 子が独自に受け付けるファイルだけ R2 |
| 公開アセット・大容量配布物（egress が支配的なもの） | **Cloudflare R2** | R2 binding | — |
| リアルタイム（DB 変更の購読） | **Supabase Realtime** | `postgres_changes` | — |
| リアルタイム（部屋・状態を持つ協調・WebSocket） | **Cloudflare Durable Objects** | Agents SDK / DO | — |
| LLM / エージェント | 長時間・Python 依存 → **backend-py**（Vercel）／状態を持つ常駐エージェント → **Agents SDK**（DO） | `llm-agent-control.md` / `ai-usage-metering` | 同じエージェントを両方に書かない |
| Webhook（Stripe 等の決済） | **Supabase Edge Functions** | 主データを更新するため親側 | — |
| Cron / キュー | 親のデータを触る → **Edge Functions / pg_cron**。子のデータだけ → **Workers Cron / Queues** | | |
| 画像変換 | **Supabase Storage の transform** | `SupabaseImage` | Cloudflare Images と併用しない |
| シークレット | **Doppler**（`mcp-doppler.md`） | Workers へは CI が `cf workers secrets` で渡す | Workers の secret を手で直接設定しない |

### 2.1 親と子の境界（契約）

| 方向 | 手段 | 禁止 |
|---|---|---|
| フロント → 子 | **Supabase の access token（JWT）を `Authorization: Bearer` で渡す**。子は JWKS（`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`）で検証し、`sub` を利用者 ID とする（雛形: `cloudflare/workers/supabase-child`） | 子が独自のログイン・パスワード・セッションを持つ |
| 子 → 親 | 親の**公開 API**（Edge Functions / PostgREST を**利用者本人の JWT で**呼ぶ）。RLS がそのまま効く | 子に `service_role` / secret key を置く。子から Postgres へ直接接続して書く |
| 親 → 子 | HTTP（Worker の URL）。子の API 契約は子の Worker 内に置く | 親が D1 を直接読む |
| 両方が同じデータを要る | **正本を 1 つに決め、もう片方はキャッシュとして扱う**（失効・再取得の手段を書く） | 両方で書き込む（二重書き込み） |

`SUPABASE_URL` は公開値なので Worker の **text binding**（秘密ではない）。CI では GitHub Environment
variable から渡す（`env-naming.md` §3.1 と同じ扱い）。

### 2.2 迷ったときの判定

1. それは**ユーザーの権限・課金・組織**に関わるか → 親（Supabase）
2. 子を止めても親が困らない（**子だけが使う状態**）か → 子（Cloudflare）
3. 両方が書きたい → 設計が誤り。正本を決め直す（ユーザーに確認）

---

## 3. `cloudflare`（Cloudflare だけ）の構成

速さとコストを最優先にする構成。**サービスを増やさず、Cloudflare の中で完結させる。**

| 関心事 | 使うもの |
|---|---|
| Web | `frameworks-on-cloudflare` / `nextjs-on-cloudflare`（Workers Static Assets） |
| API | Workers（Hono）— 雛形 `cloudflare/workers/starter` |
| DB | **D1**（SQLite）。テナントごとに分けるなら Durable Objects の SQLite（§4） |
| ファイル | R2 |
| 設定・フラグ・キャッシュ | KV |
| 状態を持つ処理・WebSocket・エージェント | Durable Objects / Agents SDK — 雛形 `cloudflare/workers/agent` |
| 非同期処理 / 定期実行 | Queues / Cron Triggers / Workflows |
| 認証 | **Better Auth（D1）**。`better-auth-*` Skill を起動する。`auth.md` の導線（パスワード再設定・メール変更・削除）は同じく必須 |
| ボット対策 | Turnstile（`turnstile-spin`） |

### 3.1 プラン（`PROJECT.md` の `cloudflare_plan`）

| 項目 | Free | Paid |
|---|---|---|
| Workers の CPU 時間 / リクエスト | **10ms** | 既定 30 秒・最大 5 分 |
| サブリクエスト / リクエスト | 50 | 10,000 |
| D1 のクエリ / 呼び出し | 50 | 1,000 |
| D1 のデータベース数 | 10 | 1,000,000（100,000 まで込み。超過分は $0.10/DB/月） |
| D1 の最大サイズ / DB | 500MB | 10GB |

**`free` で実装するなら、パスワードハッシュ・画像処理・LLM の後処理のような CPU を食う処理は
10ms に収まらない**。その時点でユーザーに `paid` への変更を確認する（黙って削らない）。
出典: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) /
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

---

## 4. テナントごとの DB（`tenant_isolation: database`）

**テナントごとの DB は Cloudflare の SQLite に置く。既定は「1 テナント = SQLite-backed Durable Object 1 つ」**
（雛形 `cloudflare/workers/tenant`）。Supabase（Postgres）でテナントごとにプロジェクトを分ける構成は採らない。

| `platform` | 構成 |
|---|---|
| `cloudflare` | **管理用 D1 を 1 つ**（テナント台帳・課金・認証）＋ **テナントごとの DO SQLite**（業務データ） |
| `supabase+cloudflare` | **管理 DB = Supabase**（認証・組織・課金・テナント台帳）＋ **テナントごとの DO SQLite**（業務データ） |
| `supabase` | `database` は選べない（`row` = RLS + テナント列。`rls` Skill） |

### 4.1 なぜ D1 を 1 テナント 1 つにしないか（既定の根拠）

| 方式 | 仕組み | 採否 |
|---|---|---|
| **Durable Objects（SQLite）** | テナント = 1 DO（`idFromName(tenantId)`）。DO ごとに SQLite（10GB / DO、数の上限なし）。binding は 1 つ | **既定**。公式 Rules of Durable Objects が *"Per-entity storage — Each user, tenant, or resource needs its own isolated database (multi-tenant SaaS, per-user data)"* を DO の用途に挙げ、Architecture guidance も *"Tenants and users make good parents and per-entity databases"* とする |
| D1 をテナントごとに作り binding | D1 の binding は Worker に静的に付き、**約 5,000 / Worker**（D1 limits）。テナント作成のたびに再デプロイが要る | 採らない（テナント数が増えると成立しない） |
| **Workers for Platforms** | テナントごとに User Worker を置き、それぞれに専用の D1 / DO を binding。dispatch Worker が振り分ける | **テナントが自分のコードを載せる**場合だけ（公式 Architecture examples の "Customers deploy their own code"）。別契約 |
| D1 REST API | 管理系の処理から API でクエリ | リクエスト経路に置かない（レイテンシ・API レート）。運用バッチ向け |

D1 の管理機能（コンソール・Time Travel）が DO SQLite には無い。必要ならバックアップ（R2 への書き出し）を
設計に入れる。

### 4.2 実装の約束（雛形 `cloudflare/workers/tenant` が満たしている）

- **テナント ID は認証を持つ Worker（API）が JWT のクレーム等から解決し**、service binding の RPC で
  DO に渡す。**URL や body のテナント ID を信用しない**。テナント DB の Worker は公開の HTTP 経路を持たない。
- **スキーマは DO のコンストラクタで `blockConcurrencyWhile()` 内に適用**する。適用済み番号は
  `_sql_schema_migrations` 表で持つ（DO の SQLite は `PRAGMA user_version` 非対応。公式の推奨パターン）。
  マイグレーションは**追加のみ**。テナントは次にアクセスされたときに最新化される（一斉配布は不要）。
- テナント台帳（テナント ID → 状態・プラン）は**管理 DB に 1 つだけ**。
- 一覧は keyset ページング（`list-pagination.md`）。想定内の入力に RPC で例外を投げない（`cloudflare.md` §5）。

---

## 5. 強制事項

- `platform` を確認せずに置き場所を決めた実装は**却下**する。
- 1 つの関心事を 2 つのプラットフォームに持たせた実装は**却下**する（既定から外すなら `PROJECT.md` の
  「責務分担」に理由を記録してから）。
- 子システムが親の DB に直接書く・`service_role` を持つ実装は**却下**する。
- `tenant_isolation: database` で、テナントの DB を 1 つの Worker に D1 binding として並べる実装・
  URL / body のテナント ID を信用する実装は**却下**する（§4）。

## 関連

- `.claude/rules/supabase-first.md`（Supabase 側の判断順）/ `.claude/rules/cloudflare.md`（`cloudflare/` の規約）
- `.claude/skills/cloudflare-stack/`（本リポジトリでの Cloudflare 実装手順）
- Cloudflare 公式 Skill: `cloudflare` / `workers-best-practices` / `durable-objects` / `agents-sdk` / `cf-cli`
