# terraform/ — Vercel + Supabase の IaC

boilerplate から量産する各アプリの外部 PaaS（Supabase / Vercel / GitHub / Doppler）を
**宣言的に**プロビジョニングする。カバレッジ調査の根拠は
[`docs/_research/2026-08-05-terraform-iac-coverage.md`](../docs/_research/2026-08-05-terraform-iac-coverage.md)。

新規アプリの立ち上げは **tfvars 1 枚 + `infra-deploy <app>` の 1 コマンド**で完結する。

---

## 実行バイナリ: HashiCorp 公式の Terraform

devenv には **releases.hashicorp.com の公式配布 zip をそのまま取り込む derivation** を入れている
（`devenv.nix` の `terraformCli`）。`pkgs.terraform` を使わないのは、Terraform 1.6 以降が BUSL で
nixpkgs がバイナリを再配布できず、**必ずソースからの Go ビルド**になるため（devenv shell の初回が数分〜）。

OpenTofu ではなく Terraform を選んでいる理由:

| | Terraform | OpenTofu |
|---|---|---|
| HCP Terraform の **managed run** | 実行できる | **実行できない**（HCP は terraform バイナリのみ） |
| HCP Terraform を state 置き場として使う | 可 | 可 |
| Sentinel / private module registry | 可 | 不可 |

state backend に HCP Terraform を推奨している以上、CLI も Terraform に揃えるのが整合的。

OpenTofu に切り替える場合は、`devenv.nix` の `terraformCli` を `pkgs.opentofu` に差し替え、
`rm terraform/.terraform.lock.hcl` してから `export TF_BIN=tofu`
（registry が `registry.terraform.io` → `registry.opentofu.org` に変わるため lock の作り直しが要る）。

バージョンを上げるときは `devenv.nix` の `terraformVersion` と `terraformDist` のハッシュを差し替える
（手順はコメントに記載）。

## コマンド（devenv）

すべて devenv shell 上の script。`.claude/rules/commands.md` のとおり、
バイナリを直接叩かずこれらを使う。

| コマンド | 内容 |
|---|---|
| **`infra-deploy <app> [env...]`** | **展開を一発実行**（terraform apply → Supabase の config / functions / buckets 反映） |
| `tf-init <app>` | provider 同期 + workspace 選択 |
| `tf-plan <app>` | 差分表示 |
| `tf-apply <app>` | 適用（`tf-apply <app> -auto-approve` も可） |
| `tf-output <app>` | 生成値の表示 |
| `tf-fmt` | `terraform/` 配下の format（auto-fix） |
| `tf-validate` | 構文・型・参照の静的検証（cached） |

`<app>` は `terraform/apps/<app>.tfvars` に対応する名前。**workspace も同名**になり、
アプリごとに state が分離される。

`tf-init` / `tf-plan` / `tf-apply` / `tf-output` は `doppler run` に包まれており、
bootstrap config のトークンが `scripts/infra/tf.sh` 経由で注入される（値は表示されない）。

### CI ゲートへの組み込み

`ci-check`（= `devenv tasks run ci:check`）に以下が入っている。credential 不要なので CI で安全に回る。

- `format-check:terraform` … `terraform fmt -check -recursive`
- `type-check:terraform` … `terraform init -backend=false` + `terraform validate`

---

## トークン（Doppler）

`.tf` にも tfvars にもトークンを書かない。`doppler run` が環境変数として注入する。

| Doppler の config | キー名 | provider が読む env | 用途 |
|---|---|---|---|
| `all` / `all` | `SUPABASE_ACCESS_TOKEN` | 同じ（読み替え不要） | Supabase Management API |
| `all` / `all` | `VERCEL_TOKEN` | **`VERCEL_API_TOKEN`** | Vercel |
| `all` / `all` | `GH_TOKEN` | **`GITHUB_TOKEN`** | GitHub |
| `all` / `all` | `DOPPLER_TOKEN` | 同じ（読み替え不要） | Doppler 自身 |
| `<app>` / `bootstrap` | `SUPABASE_DB_PASSWORD` | **`TF_VAR_supabase_db_password`** | project の DB パスワード |

**キー名は「そのツールが実際に読む名前」に揃えてある**ので、大半は読み替え不要でそのまま届く。
`scripts/infra/tf.sh` の `bridge_env` は、**同じ資格情報を 2 つのツールが別名で読む 3 件だけ**を写す
（`VERCEL_TOKEN`→`VERCEL_API_TOKEN` / `GH_TOKEN`→`GITHUB_TOKEN` / `SUPABASE_DB_PASSWORD`→`TF_VAR_*`）。
プロセス内の export なので `.claude/rules/env-naming.md` §5 の対象外。

> `GH_TOKEN` だけ短いのは、**`GITHUB_` が GitHub Actions の予約 prefix**で Doppler に置けないため
> （`dev`/`stg`/`prd` は GitHub へ sync される）。かつ `GH_TOKEN` は `gh` CLI の公式名なので、
> これは省略形ではなく正しい名前である。**`all` と `<app>/bootstrap` は sync を張っていないので、
> `SUPABASE_*` / `VERCEL_*` をフルネームで持てる**（`.claude/rules/env-naming.md` §1 / §4）。

---

## state backend

**既定はローカル state**（`terraform/.tfstate/`、gitignore 済み）。初回の 1 人検証向け。

> ⚠️ **state には secret が平文で入る**（`supabase_project.database_password`、
> persistent branch の DB password / jwt_secret、`doppler_secret` の値）。
> チームで運用するなら必ず暗号化された remote backend に切り替えること。

AWS を使わない構成なので **HCP Terraform の無料枠**（5 users まで、remote state + locking + run）を推奨。
`versions.tf` の `backend "local"` を削除し、コメントアウトしてある `cloud` ブロックを有効化する。

---

## 責務分担: config.toml と Terraform

**Supabase のサービス設定は `supabase/config.toml` が single source of truth**（`.claude/rules/supabase-config.md`）。
これは Terraform を入れても変わらない。Terraform が担うのは **config.toml では作れないもの**だけ。

| 対象 | source of truth | 反映経路 |
|---|---|---|
| Auth / API / Storage 設定、**メールテンプレート** | **`supabase/config.toml`** | `supabase config push --project-ref <ref>`（`scripts/supabase/deploy-config.sh`） |
| Edge Functions | **`supabase/config.toml` + `supabase/functions/`** | `devenv tasks run deploy:functions` |
| Storage buckets | **`supabase/config.toml`** | `supabase seed buckets --linked` |
| DB スキーマ / RLS / migration | **Drizzle** | `migrate.yml` |
| **Supabase project / persistent branch** | **Terraform** | `tf-apply` |
| **Vercel project / 環境変数** | **Terraform** | `tf-apply` |
| **GitHub environment / 承認ゲート / repo 生成** | **Terraform** | `tf-apply` |
| **Doppler project / 生成値 / GitHub Actions sync** | **Terraform** | `tf-apply` |

> Terraform 側にも `supabase_settings` / `supabase_edge_function` という resource は存在するが、
> **意図的に使っていない**。使うと config.toml と二重書き込みになって drift するため
> （`.claude/rules/clean-code.md` の重複コード禁止）。

### Terraform が ref の供給元（ローカルと CI の 2 経路）

`config push` / `seed buckets` / `functions deploy` は対象 project の ref を必要とする。
persistent branch の ref は Terraform が branch を作るまで存在せず、しかも
**`SUPABASE_` prefix は Doppler に登録できない**（`.claude/rules/env-naming.md` §3.1）ので、
ref は Doppler からは供給されない。**Terraform が唯一の供給元**で、経路は 2 つある。

| 経路 | 供給の仕方 | 使うのは |
|---|---|---|
| **ローカル** | `terraform output supabase_env_refs` | `infra-deploy <app>`（新規展開） |
| **CI** | Terraform が各 GitHub Environment に **Actions variable `SUPABASE_PROJECT_REF`** を書く | `.github/workflows/deploy-supabase.yml`（継続デプロイ） |

```bash
# ローカルから単発で流す場合
export ENV=staging
export DEPLOY_SUPABASE_PROJECT_REF="$(tf-output myapp -json supabase_env_refs | jq -r .staging)"
devenv tasks run -P staging deploy:supabase   # link → config push → buckets → functions
```

> ⚠️ **輸送用の変数名が `SUPABASE_PROJECT_REF` ではないのは意図的。**
> devenv の enterShell は `set -a; . env/<svc>/.env.$ENV` を行うため、その env ファイルが
> 定義する変数は外から渡した同名の値を上書きする。`env/backend/.env.local` は実際に
> `SUPABASE_PROJECT_REF=`（空）を定義していた（本対応で削除済み）ので、同じ定義が
> `.env.<ENV>` に復活した瞬間に **ref が空のまま deploy が走る**。
> `DEPLOY_SUPABASE_PROJECT_REF` は devenv も env ファイルも
> 定義しない名前なので確実に伝わり、`scripts/supabase/lib.sh` の `sb_require_project_ref` が
> `SUPABASE_PROJECT_REF` へ反映する（`migrate.yml` の `MIGRATE_POSTGRES_URL` と同じ対策）。

`sb_require_project_ref` は未設定を検出してローカル / CI 双方の取得方法を出しつつ止める
（env ファイルに ref をハードコードさせないため）。

### 継続デプロイ: 展開は一度きり、以降は push で回る

`infra-deploy` は**アプリごとに一度**動かすもので、2 回目以降は git push だけで完結する。

| 対象 | 契機 | 担当 |
|---|---|---|
| Vercel（1 project。web + api の services） | push | **Vercel の git 連携**（`vercel_project.git_repository` が接続済み。追加作業なし） |
| Drizzle マイグレーション | push（`drizzle/**`） | `.github/workflows/migrate.yml` |
| Supabase config / functions / buckets | push（`supabase/**`） | `.github/workflows/deploy-supabase.yml` |
| Cloudflare Workers（`platform` に cloudflare を含む場合） | push（`cloudflare/**`）。PR は dry-run | `.github/workflows/deploy-cloudflare.yml` |

CI が必要とする値の供給は、**性質で保管先が分かれる**（`.claude/rules/env-naming.md` §3.1）:

| 値 | 性質 | 供給元 | workflow での参照 |
|---|---|---|---|
| `SUPABASE_PROJECT_REF` | **非機密**（`https://<ref>.supabase.co` として公開される） | **Terraform → GitHub Environment variable** | `vars.SUPABASE_PROJECT_REF` |
| `SUPABASE_ACCESS_TOKEN` | **シークレット** | **Doppler → GitHub sync**（`doppler` MCP で投入） | `secrets.SUPABASE_ACCESS_TOKEN`（読み替え不要） |
| `MIGRATE_POSTGRES_URL` | シークレット | Doppler → GitHub sync（`infra-deploy` が投入） | `secrets.MIGRATE_POSTGRES_URL`（migrate.yml） |
| `CLOUDFLARE_ACCOUNT_ID` | **非機密**（API の URL に載る識別子） | **Terraform → GitHub Environment variable**（tfvars の `cloudflare_account_id`。repository variable。環境は cf の `--mode` で分ける） | `vars.CLOUDFLARE_ACCOUNT_ID`（deploy-cloudflare.yml） |
| `CLOUDFLARE_API_TOKEN` | シークレット | Doppler → GitHub sync（`doppler` MCP で投入） | `secrets.CLOUDFLARE_API_TOKEN`（読み替え不要） |

> ⚠️ **migration の接続先を `POSTGRES_URL` という名前で Doppler に置かない。** その名前は
> Vercel Marketplace の Supabase 連携が **Vercel に**注入するアプリ実行時用の値
> （transaction pooler）であり、Doppler に同名を作ると二重管理になる
> （`.claude/rules/env-naming.md` §2）。migration は **session pooler(:5432)** でなければ
> prepared statement が使えず落ちるので、用途ごと別のキー名にしてある。

> ⚠️ **`SUPABASE_ACCESS_TOKEN` は Terraform では作らない。** Supabase の access token は
> organization 全体の Management API を叩ける強い資格情報であり、Terraform に持たせると
> state に平文で載る。`doppler` MCP で各 config（dev / stg / prd）へ投入すること
> （`tf-output` の `manual_followups` が未投入時のリマインダを出す）。
> CI 用には**専用の access token を発行**して、失効・ローテーションを分離できるようにするとよい。

> ⚠️ **デプロイ順序は制御できない。** main への push で Vercel のビルド・`migrate.yml`・
> `deploy-supabase.yml` が並行して走る（Vercel の git 連携は Actions から待たせられない）。
> **マイグレーションは加算的（expand → contract）にして順序非依存にすること。**

### この boilerplate は `supabase/config.toml` を持たない

設定の SSOT は config.toml だが、**ファイル自体は各アプリ側で用意する方針**なので
このリポジトリには置いていない。そのため deploy スクリプトは config.toml の不在を検出して
**声を出してスキップ**する（`deploy-config.sh` / `deploy-buckets.sh`）。

> ⚠️ これは無視できないガードである。Supabase CLI は **config.toml が無いと既定値をロードする**
> （`supabase status` がディレクトリ名から project 名を推定して動くのがその証拠）。
> ガード無しで `config push` を踏むと、リモートの Auth 設定が CLI 既定値で上書きされ、
> メールテンプレートの配線も `verify_jwt` も失われる。

### 管理しないもの（Terraform 側）

| 対象 | 理由 |
|---|---|
| **外部 API キー**（OpenAI / Stripe 等） | state に平文で載るため → doppler MCP で投入（`.claude/rules/mcp-doppler.md`） |
| Doppler → Vercel / Supabase の native sync | provider に resource が無い。**そのぶん Terraform が Vercel へ直接 env を書く**ので不要 |

## Supabase の GitHub 連携は使わない前提

Branching に GitHub 連携は不要（2026-05-04 に「Git なしの Branching」が全 project の既定）。
連携が担っていた仕事はすべて代替済み:

| GitHub 連携がやること | この構成での代替 |
|---|---|
| `config.toml` 同期（auth / api / storage・メールテンプレート） | **`supabase config push --project-ref <ref>`**（`deploy-supabase.yml` が push ごとに実行。ref は Terraform が書いた Actions variable） |
| Edge Functions のデプロイ | `devenv tasks run deploy:functions`（同じく `deploy-supabase.yml`） |
| Storage buckets のデプロイ | `supabase seed buckets --linked`（同上。元々連携外） |
| migration の自動実行 | 元々使っていない（Drizzle + `migrate.yml`） |

つまり **config.toml は SSOT のまま**で、GitHub 連携という「配送経路」だけを CLI に置き換える。

### そもそも連携では production の Auth 設定が届かない

公式は production への適用対象をこう定義している（[GitHub integration](https://supabase.com/docs/guides/deployment/branching/github-integration)）:

> "New migrations are applied, Edge Functions declared in `config.toml` are deployed,
>  Storage buckets declared in `config.toml` are deployed."
> "**All other configurations, including API, Auth, and seed files, are ignored by default.**"

| 対象 | 連携が適用するもの |
|---|---|
| ephemeral / persistent branch | config.toml が丸ごと同期（Auth / API 含む。`[remotes.*]` 必須） |
| **production** | **migrations / Edge Functions / Storage buckets のみ** |

→ 連携を採用しても **production の Auth 設定・メールテンプレート・SMTP は別経路が必要**になる。
連携の接続自体も API / CLI が無く project ごとに dashboard 作業が要るため、
「コマンド一発」を優先するなら連携を使わない一択になる。

### 「PaaS 側に取りに来させる」配線は Vercel については自動化済み

| PaaS | pull 型の配線 | Terraform で作れるか |
|---|---|---|
| **Vercel** | `vercel_project.git_repository` が repo を接続 → 以降は git push で Vercel が取りに来る | **✓ 作れる**（`infra-deploy` に含まれる） |
| **Supabase** | GitHub Integration | **✗ 不可**（Management API に endpoint 無し / CLI にコマンド無し） |

この非対称性が、Supabase だけ push 型にしている理由。

> ℹ️ これにより `[remotes.*]` の**無言スキップ**（`.claude/rules/supabase-config.md` §1.5）も避けやすくなる。
> あれは GitHub 連携の config 同期ステップで起きる挙動で、`--project-ref` を明示する push では
> 対象が曖昧にならない。

---

## 残る手動作業（org につき一度きり）

| # | 項目 | 頻度 |
|---|---|---|
| 1 | アカウント / org / 課金プラン | org 単位で一度きり |
| 2 | **Vercel GitHub App の install** | GitHub org 単位で一度きり（provider docs 明記の前提） |
| 3 | **Doppler ⇄ GitHub の integration 作成** | Doppler workplace 単位で一度きり（provider に resource が無い） |

3 の作成後、その integration ID を `doppler_github_integration_id` に渡すと
`migrate.yml` 用の `MIGRATE_POSTGRES_URL` が GitHub Environment secrets に自動で届く。

**アプリを増やすときの手動作業はゼロ**（1〜3 は使い回される）。

---

## 新規アプリの立ち上げ手順

```bash
# 1) 入力を用意（非機密のみ。トークンは書かない）
cp terraform/apps/example.example.tfvars terraform/apps/myapp.tfvars
$EDITOR terraform/apps/myapp.tfvars

# 2) 差分を確認
tf-plan myapp

# 3) 展開（terraform apply → Supabase 反映まで一発）
infra-deploy myapp

# 4) 埋め残しの確認（backend_urls 未指定など）
tf-output myapp
```

`infra-deploy` は Terraform の `supabase_env_refs` output から環境ごとの ref を解決し、
`ENV` と `SUPABASE_PROJECT_REF` を渡して `scripts/supabase/deploy.sh` を各環境で実行する。
環境を絞るなら `infra-deploy myapp production` のように指定する。

`manual_followups` output に、Terraform では埋められなかった項目が列挙される。

---

## 既存アプリの取り込み（import）

`scripts/infra/*.sh` で作成済みのリソースは作り直さずに import できる。

```bash
tf-init myapp
terraform import -var-file=apps/myapp.tfvars 'module.supabase.supabase_project.this' <project-ref>
terraform import -var-file=apps/myapp.tfvars 'module.vercel.vercel_project.app'      <project-id>
```

> ⚠️ `supabase_branch` の import は **persistent かどうかを判定できない**（provider の既知の制約）。
> 取り込み後に `persistent = true` が設定されていることを `tf-plan` で必ず確認すること。

---

## 未検証の項目（実機で確認すること）

| 項目 | 内容 |
|---|---|
| `supabase_branch` × GitHub 連携なし | provider は `git_branch` を必須にし、`branch_name` と `git_branch` の両方に同じ値を送る。連携を張っていない project での挙動（無害なラベル扱いか、エラーか）は未検証 |
| branch ref の取り扱い | `supabase_env_refs` output は branch の `database.id` を branch project ref として扱っている（provider schema の description に基づく）。`supabase config push --project-ref` に渡す前に実値を確認する |
| `supabase_branch` のインスタンスサイズ | Management API は `desired_instance_size` を受け付けるが **provider が公開していない** → branch は既定サイズになる |
| **CI での `supabase link`** | `deploy:supabase` は `link → config push → buckets → functions` の順で走る。`config push` / `functions deploy` は `--project-ref` を取るので link 不要だが、**`seed buckets --linked` は link を要求する**。非対話の CI で `supabase link` が DB パスワードを要求するかは未検証で、とくに **persistent branch の DB パスワードは Supabase が生成する**ため `SUPABASE_DB_PASSWORD` では通らない可能性がある。`deploy-supabase.yml` の初回実行で確認すること（要求される場合は buckets だけ別扱いにする） |
| **CI の access token の権限** | Supabase の access token は organization 全体の Management API を叩ける。CI 用に専用トークンを発行してローテーションを分離することを推奨（プロジェクト単位にスコープする仕組みは Supabase 側に無い） |
