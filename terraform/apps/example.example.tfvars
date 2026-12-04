# 新規アプリを立ち上げるときの入力テンプレート。
#   cp terraform/apps/example.example.tfvars terraform/apps/<app>.tfvars
#   $EDITOR terraform/apps/<app>.tfvars
#   tf-plan <app>
#
# ⚠️ ここには **非機密値だけ**を書く。トークン / DB パスワードは書かない
#    （tf-* script が Doppler の bootstrap config から環境変数で注入する）。
#    apps/*.tfvars は .gitignore 対象（*.example.tfvars だけコミットされる）。

# ── 共通 ──────────────────────────────────────────────────────────────────
app_name = "myapp"

# ── GitHub ────────────────────────────────────────────────────────────────
github_owner      = "your-org"
github_repository = "myapp"

# 既存 repo に適用するなら false のまま。
# true にすると boilerplate の template repository から新規 repo を生成する。
create_github_repository = false
# github_template = {
#   owner                = "TItabashBoilerplates"
#   repository           = "shadcn-boilerplate"
#   include_all_branches = true
# }

# production の migration を承認するユーザー（GitHub ログイン名）。
production_reviewers = ["your-github-login"]

# ── Supabase ──────────────────────────────────────────────────────────────
supabase_organization_id = "your-org-slug"
supabase_region          = "ap-northeast-1"
supabase_instance_size   = "micro"

# ⚠️ Auth / API / Storage / メールテンプレート / Edge Functions / Storage buckets は
#    supabase/config.toml が single source of truth（.claude/rules/supabase-config.md）。
#    Terraform では指定しない。反映は `supabase config push --remote=<ref> --yes` /
#    `devenv tasks run deploy:functions` / `supabase seed buckets` が担う。
#    対象の ref は `tf-output <app>` の supabase_env_refs で取得できる。

# ── Vercel ────────────────────────────────────────────────────────────────
# 個人アカウントなら空文字のまま。
vercel_team_id = ""

# Vercel project は 1 つ（名前 = app_name）。web と backend-py はリポジトリルートの
# vercel.json の services として同じ project・同じドメインに載る。

# backend の公開 URL = アプリの公開ドメイン（FastAPI は /api/* で受ける）。
# mobile / desktop 向けに Doppler へ配る。web は同一オリジン + service binding なので使わない。
# preview の URL は team slug 依存で Terraform からは確定できないため、
# 必要な環境だけ実 URL を明示する（未指定の環境は配線しない）。
backend_urls = {
  production = "https://myapp.vercel.app"
}

# ── Cloudflare（PROJECT.md の platform に cloudflare を含む場合のみ）──────────────
# 1 アカウントに環境（cf の --mode）ごとの Worker / D1 / R2 を置く（production は素の名前、他は -<mode>）。
# API token は秘密なので書かない（Doppler の dev/stg/prd に CLOUDFLARE_API_TOKEN → GitHub へ sync）。
# cloudflare_account_id = "<account id>"

# ── Doppler ───────────────────────────────────────────────────────────────
# 省略すると app_name。doppler.yaml の project 名と一致させる。
# doppler_project = "myapp"

# Doppler ⇄ GitHub の integration は dashboard でしか作れないため、作成済みの ID を渡す。
# 空のままだと migrate.yml 用の MIGRATE_POSTGRES_URL が GitHub Environment に届かない。
doppler_github_integration_id = ""
