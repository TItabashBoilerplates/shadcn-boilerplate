variable "owner" {
  description = "GitHub owner（org もしくは user）。"
  type        = string
}

variable "repository" {
  description = "リポジトリ名。"
  type        = string
}

variable "create_repository" {
  description = "true なら template repository から新規生成する。"
  type        = bool
  default     = false
}

variable "template" {
  description = "生成元の template repository（create_repository = true のときのみ）。"
  type = object({
    owner                = string
    repository           = string
    include_all_branches = optional(bool, false)
  })
  default = null
}

variable "visibility" {
  description = "生成する repo の可視性。"
  type        = string
  default     = "private"
}

variable "environments" {
  description = "環境名 → { git_branch, github_environment, ... } の map。"
  type = map(object({
    git_branch         = string
    github_environment = string
    doppler_config     = string
  }))
}

variable "production_reviewers" {
  description = "production environment の required reviewers（GitHub ログイン名）。"
  type        = list(string)
  default     = []
}

variable "supabase_env_refs" {
  description = <<-EOT
    環境名 → Supabase project ref（非 production は persistent branch の ref）。
    各 GitHub Environment に `SUPABASE_PROJECT_REF` という **Actions variable** として書き込み、
    `.github/workflows/deploy-supabase.yml` がデプロイ先の特定に使う。

    ⚠️ この値を Doppler 経由で配ってはならない。`SUPABASE_` prefix は Doppler に登録できず、
       登録するとその config の sync 全体が予約値違反で落ちる（.claude/rules/env-naming.md §3）。
  EOT
  type        = map(string)
}

variable "cloudflare_account_id" {
  description = <<-EOT
    Cloudflare account id。repository の Actions variable `CLOUDFLARE_ACCOUNT_ID` として書き込み、
    `.github/workflows/deploy-cloudflare.yml` が使う。環境は cf の --mode（Worker / D1 名に -<mode>）で
    分けるので 1 つでよい。Cloudflare を使わないなら空。
  EOT
  type        = string
  default     = ""
}
