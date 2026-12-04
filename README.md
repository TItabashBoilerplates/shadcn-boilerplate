# shadcn-boilerplate

## Description

This is a full-stack application boilerplate with a multi-platform frontend and backend services:

> **template から新しいプロジェクトを起こしたら、最初に [`PROJECT.md`](PROJECT.md) を埋める。**
> AI 向けの設定は 2 層に分かれている: `.claude/` / `AGENTS.md` は**スタック層**（技術規約。プロジェクトを跨いで同じ）、
> `PROJECT.md` は**プロダクト層**（そのアプリの決定事項: 配布形態・テナント・使うサービス・意図的な逸脱）。
> `PROJECT.md` の `mode` を `product` にし、`TODO` を埋め、`supabase/config.toml` を作るまでが初期化
> （`frontend/policy/project-manifest.policy.test.ts` が CI で検査する）。

- **Frontend (Web)**: Next.js 16, React 19, shadcn/ui, TailwindCSS 4, Bun
- **Frontend (Mobile)**: Expo 57, React Native 0.86, gluestack-ui, NativeWind 5
- **Backend**: FastAPI (Python) with Supabase Edge Functions (Deno)
- **Database**: PostgreSQL with Drizzle ORM for schema management and pgvector extension

## Tech Stack

| Layer                 | Technology                                       |
| --------------------- | ------------------------------------------------ |
| **Frontend (Web)**    | Next.js 16, React 19, TypeScript, Bun            |
| **Frontend (Mobile)** | Expo 57, React Native 0.86, TypeScript           |
| **UI (Web)**          | shadcn/ui, MagicUI, Radix UI, TailwindCSS 4      |
| **UI (Mobile)**       | gluestack-ui, NativeWind 5, TailwindCSS 4        |
| **State**             | TanStack Query v5 (server), Zustand (global)     |
| **Architecture**      | Feature Sliced Design (FSD)                      |
| **i18n**              | next-intl (en, ja)                               |
| **Backend**           | FastAPI (Python), Supabase Edge Functions (Deno) |
| **Database**          | PostgreSQL, Drizzle ORM, pgvector                |
| **Auth**              | Supabase Auth                                    |

## Project Structure Highlights

### Monorepo Configuration

This project uses an **independent monorepo structure without a root package.json**:

- **`drizzle/`**: Database schema management (independent package, Bun)
- **`frontend/`**: Next.js 16 + Expo monorepo (Bun workspace, Vite+ toolchain)
- **`backend-py/`**: Python FastAPI (uv, independent)

Each directory has its own dependencies and node_modules/, cleanly separated.

### Package Managers

Using optimal package managers for each component (バージョンは devenv が管理):

- **Frontend**: Bun (fast, Node.js compatible)
- **Backend Python**: uv (Rust-based, fast dependency management)
- **Drizzle**: Bun (same as frontend)
- **Edge Functions**: Deno (built-in package manager)

### ni Commands (Package Manager Abstraction)

このプロジェクトでは [ni](https://github.com/antfu-collective/ni) を使用してパッケージマネージャーを抽象化しています。内部では Bun が使用されますが、コマンドは `ni`/`nr`/`nlx` を使用してください。

| ni              | Bun equivalent       | 説明                           |
| --------------- | -------------------- | ------------------------------ |
| `ni`            | `bun install`        | 依存関係をインストール         |
| `ni package`    | `bun add package`    | パッケージを追加               |
| `ni -D package` | `bun add -d package` | 開発依存として追加             |
| `nr script`     | `bun run script`     | package.json のスクリプト実行  |
| `nlx command`   | `bunx command`       | パッケージを一時的に実行       |

### Frontend Packages

The frontend monorepo (`frontend/packages/`) contains the following shared packages:

| Package | Description |
|---------|-------------|
| `@workspace/ui-web` | shadcn/ui + MagicUI components for web |
| `@workspace/ui-mobile` | gluestack-ui components for mobile |
| `@workspace/types` | Supabase types (auto-generated) |
| `@workspace/api-client` | Backend API client (Hey API + TanStack Query) |
| `@workspace/auth` | Authentication utilities |
| `@workspace/tokens` | Design tokens (colors, spacing) |
| `@workspace/query` | TanStack Query configuration |
| `@workspace/client` | Supabase client (@supabase/ssr) |
| `@workspace/logger` | Logging (Pino) |
| `@workspace/onesignal` | OneSignal push notifications |
| `@workspace/utils` | Utility functions |

### Unified Code Quality

Unified code quality management across all projects:

- **Frontend / Drizzle / Cloudflare**: Vite+（Oxlint / Oxfmt / Vitest。設定はルートの `.oxlintrc.json` / `.oxfmtrc.json`）
- **Backend Python**: Ruff (lint) + MyPy (type check)
- **Edge Functions**: Deno native tools
- **Unified Commands**: `lint`, `format`, `ci-check` (devenv scripts on PATH)

## Development Environment

For this project, we recommend the following development setup:

- Frontend: Utilize Visual Studio Code's workspace feature
- Backend: Use Visual Studio Code's devcontainer functionality

By adopting these environments, we can ensure efficient development and maintain consistency across the team.

## Architecture

### Frontend Architecture

- **Web Application**: Next.js 16 with App Router and Turbopack for development
- **Mobile Application**: Expo 57 with React Native 0.86 and Expo Router
- **Architecture**: Feature-Sliced Design (FSD) methodology with strict layer organization
- **UI Framework (Web)**: shadcn/ui + MagicUI components built on Radix UI with TailwindCSS 4
- **UI Framework (Mobile)**: gluestack-ui components with NativeWind 5 (TailwindCSS for React Native)
- **Tech Stack**: React 19, TypeScript, Bun package manager
- **Task Runner**: Vite Task (`vp run`) for monorepo tasks

### Backend Architecture

- **Python Backend**: FastAPI application in `backend-py/` using clean architecture patterns
- **Edge Functions**: Supabase Edge Functions using Deno's native `Deno.serve` API for lightweight serverless functions
- **Database**: PostgreSQL with **Drizzle ORM** for schema management, includes pgvector extension for embeddings
- **Infrastructure**: Supabase for auth/database (Docker, managed by Supabase CLI), FastAPI managed via devenv 2.0 native process manager (TUI)

#### Configuration Management

- **Supabase Services** (`supabase/config.toml`): Auth, Storage, API settings, service-level configurations
  - 📌 `config.toml` の有無は [`PROJECT.md`](PROJECT.md) の `mode` で決まる。`boilerplate` では**意図的に置かない**（`project_id` / `[remotes.*]` がプロジェクトごとに異なるため）。template から起こして `mode: product` にする時点で作成する（[`.claude/rules/supabase-config.md`](.claude/rules/supabase-config.md) §0）
- **Database Schema** (`drizzle/`): Tables, RLS policies, Realtime publications, functions, triggers managed with Drizzle ORM

### Key Features

- Multi-client architecture with corporate users, general users, and virtual users
- Chat system with rooms, messages, and user relationships
- Vector embeddings for AI/ML features
- Clean separation between user types and permissions

## Requirements

- [Docker Desktop](https://www.docker.com/) (Supabase ローカル環境用)
- [devenv](https://devenv.sh/getting-started/) (Nix ベースの開発環境)
- [direnv](https://direnv.net/) + シェルフック設定

> Make は **不要**。日常コマンドはすべて devenv の **scripts** (PATH 直結) と **tasks** (`devenv tasks run <name>`) で提供される。Makefile は deprecated。

### devenv が提供するツール

以下のツールは devenv が自動で管理するため、個別インストールは不要です:

| ツール | 用途 |
|--------|------|
| Node.js 26 | Frontend, Drizzle |
| Python 3.14 | Backend |
| Deno | Edge Functions |
| Bun | Frontend パッケージ管理 |
| uv | Python パッケージ管理 |
| Supabase CLI | データベース・認証 |
| ni / nr / nlx | パッケージマネージャー抽象化 |
| Maestro | UI テスト / E2E テスト（`.maestro/README.md`。ローカル ⇄ 本番を `--env` で切替） |
| Doppler CLI | シークレット管理 |
| gh / jq | インフラブートストラップ |
| Stripe CLI (`stripe`) | 決済（Webhook のローカル転送・イベント再現） |
| Sentry CLI (`sentry-cli`) | 監視（source map / debug file アップロード・release 作成） |
| LiveKit CLI (`lk`) | リアルタイム音声・映像（トークン発行・room 操作） |
| Resend CLI (`resend`) | メール配信（nixpkgs 未収録のため bunx 経由の script） |
| Adapty CLI (`adapty`) | モバイル課金・paywall（同上） |
| fal CLI (`fal`) | fal.ai の生成 AI 推論 / serverless（Python 製のため uvx 経由の script）。**fal を触る窓口は CLI に一元化**（fal-ai MCP は廃止）。**ローカルは `fal auth login` の OAuth、CI / クラウド sandbox は Doppler の `FAL_KEY`** を script が自動で切り替える |
| Vercel CLI (`vercel`) | デプロイ・ログ・env の日常運用（同上）。**プロビジョニングは REST API のまま** |

> 外部サービス CLI の選定理由（何を入れて何を入れなかったか）は
> [`docs/_research/2026-08-06-service-clis.md`](docs/_research/2026-08-06-service-clis.md) を参照。
> OneSignal CLI は macOS 限定 / Beta / React Native 非対応で **REST API を置き換えられない**ため
> 導入していない（Edge Functions からの REST 連携が正しい実装）。
> RevenueCat は公式 CLI が存在せず、公式 MCP サーバと Agent Skill を使う。
> EAS CLI は `nlx eas-cli`（常に最新）+ `eas.json` の `cli.version` で pin するのが公式の方式。

> 環境変数は devenv の **profiles** で管理する。**local が既定**（`-P` 指定なしで base enterShell が `env/<service>/.env.local`（非機密）をロードし、シークレットは Doppler から注入する）。`-P dev` / `-P staging` / `-P production` を付けると後勝ちで env を上書きする。dotenvx は不要。**シークレット・リモートの値は Doppler 一本**（ファイルフォールバックは廃止。新規キーは `doppler-set <KEY>`）。ローカル非機密の env ファイル (`env/<service>/.env.local`) は配置されていなくても profile アクティベーション自体はエラーにならず（`[ -f ] && . ` ガードのため）、後で置けば即読み込まれる。

## Setup

### 1. devenv + direnv のインストール

```bash
# Nix をインストール (未インストールの場合)
curl -sSfL https://install.determinate.systems/nix | sh -s -- install

# devenv をインストール（**v2.4.0 以上**。devenv.yaml の require_version が下限を強制する）
#   2.2.2 以前は `devenv tasks run` が稼働中デーモンの管理ファイルを消すバグを踏む（2.3.0 で修正）。
#   nixpkgs 側の版は古いことがあるので、リリースを直接指定して入れる。
nix profile add --accept-flake-config github:cachix/devenv/v2.4.0
# すでに古い devenv が入っているなら: nix profile upgrade devenv

# direnv をインストール
brew install direnv
```

> **devenv は 2.1 以上が必要**（`devenv.yaml` の `require_version: ">=2.1"` で宣言している）。
> 一度入れた devenv は自動では上がらないので、**既に入っている場合はまずバージョンを確認**する:
>
> ```bash
> devenv --version
> # 古ければ更新（入れ方に合わせてどちらか）
> nix profile upgrade devenv     # nix profile install で入れた場合
> nix-env -u devenv              # nix-env --install で入れた場合
> ```
>
> **古い CLI は `devenv.yaml` の知らないキーをエラーにせず黙って無視する。**
> そのため症状は「設定を書いたのに効かない」「CI（常に最新の devenv）は通るのに手元だけ挙動が違う」
> という形でしか出ない（実際に `nixpkgs.allow_unfree` が 2.0.x で無視され、unfree パッケージの
> 許可が効かない事故が起きている）。**devenv.yaml の設定が効いていないと感じたら、まず
> `devenv --version` を疑うこと。** 2.1 以上なら `require_version` が明示的なエラーで止めてくれる。

シェルフックを `~/.zshrc` に追加:

```bash
eval "$(direnv hook zsh)"
```

設定を反映:

```bash
source ~/.zshrc
```

### 2. Nix バイナリキャッシュの設定 (推奨)

ビルド済みパッケージをダウンロードできるようにするため、trusted-users を設定します。
未設定でも動作しますが、初回の `devenv shell` が大幅に遅くなります。

```bash
sudo sh -c 'echo "trusted-users = root $(whoami)" >> /etc/nix/nix.conf'
sudo launchctl kickstart -k system/org.nixos.nix-daemon
```

### 3. 開発環境のアクティベート（初回のみ `direnv allow` が必要）

direnv はセキュリティ上の理由から、初回のみ手動で `.envrc` を信頼することを宣言する必要があります:

```bash
cd shadcn-boilerplate
direnv allow
```

これ以降は `cd` するだけで自動的に devenv 環境がアクティベートされます:

```bash
cd shadcn-boilerplate
# direnv: loading .envrc
# direnv: using devenv
# ✓ Building shell in 250ms
# devenv: Node, Python, Deno, Bun, uv が PATH 上に揃う（バージョンは devenv.lock に固定）
```

- 初回のみ Nix ビルドが走るため数分かかります。2回目以降は数百ミリ秒です
- ディレクトリを離れると自動的にディアクティベートされます（`exit` は不要）
- `.envrc` の内容が変わった場合のみ、再度 `direnv allow` が必要になります

> **Note**: direnv を使わない場合は `devenv shell` で手動アクティベートできます。

### 4. プロジェクトの初期化

**初回のみ**、対話セットアップを実行します:

```bash
init   # Doppler login + setup（シークレット管理）等の初回セットアップ（対話）
```

`devenv shell` に入っただけで以下は **自動実行** される（`setup:*` task / `before = [ "devenv:enterShell" ]` + `execIfModified`）:

- Doppler 紐付け（`setup:doppler` → `doppler setup --no-interactive`。ログイン済みなら project/config を idempotent に紐付け）
- Frontend / Drizzle 依存関係のインストール（`bun install --frozen-lockfile`）
- Backend Python 依存関係のインストール（`uv sync --frozen --group dev`）

> 依存・Doppler 紐付けの**非対話**部分は setup:* task が自動同期する。`doppler login`（ブラウザ認証）のような**対話**部分は `init` コマンドで一度だけ行う（`doppler.yaml` の `<doppler-project>` を実プロジェクト名に置換してから）。詳細は `env/README.md` / `.claude/skills/doppler/SKILL.md`。Docker (Supabase ローカル用) は外部依存なので `docker info` で動作確認しておくこと。

### 5. 環境変数の設定

環境変数はコンポーネント別に `env/` ディレクトリで管理しています:

```
env/
├── README.md                  # env/ の構成・方針（詳細はこちら）
├── backend/.env.local         # Backend 非機密 config (Supabase URL 等)
├── frontend/.env.local        # Frontend 非機密 config (Next.js)
└── migration/.env.local       # Database migration 非機密 config (POSTGRES_URL)
```

> シークレット・リモート値は Doppler 一本（ファイルに置かない）。新規キーは `doppler-set <KEY>`。

**シークレットは Doppler 管理**（ファイルフォールバックは廃止）。`env/<service>/.env.<ENV>` には
**非機密 config のみ**を置く。読み込みは環境変数 `ENV`（既定 `local`）駆動で、`env/<service>/.env.$ENV`
を source し、シークレットは Doppler の対応 config から注入する（未接続なら警告）。詳細は
[`env/README.md`](env/README.md) と `.claude/skills/doppler/SKILL.md`。`-P <profile>` は対応する `ENV`
を export する。env ファイルは `.env.local` 以外すべて gitignore 対象。

### 6. データベースセットアップ

```bash
devenv tasks run app:migrate-dev   # マイグレーション生成 + 適用 + 型生成（フルフロー）
```

## Execution

After successfully completing the setup, you can start the application using one of the following commands:

### Light default — `devenv up`

`devenv up` (profile 指定なし = local 既定) は **軽量セット** を起動します:

- Supabase (Docker, `supabase:start` task が backend の `before` で自動先行)
- backend (FastAPI, port 4040)
- storybook (port 6006)

```bash
devenv up   # 軽量セット (TUI 付き)
stop        # 全停止 (devenv processes + Supabase Docker)
```

TUI で各プロセスのリアルタイムログ・個別再起動が可能。Ctrl+C で TUI を終了したあと、Supabase Docker を完全に停止するには `stop` を別ターミナルで実行する。

> Supabase は devenv 管理外（独立した Docker コンテナ群）。手動制御が必要なときは `supabase-start` / `supabase-stop` script を使う。

### モノレポのフロントエンドアプリ起動 (opt-in)

`frontend/apps/<name>` 配下の各アプリは **opt-in process** として登録されており (`start.enable = false`)、`devenv up` 単体では起動しません。明示指定または preset script を使います:

| 起動内容 | コマンド |
|---|---|
| 軽量セット (backend + storybook のみ) | `devenv up` |
| 軽量セット + Next.js (web) | `dev-web`（= `devenv up backend storybook web`） |
| 軽量セット + Expo Metro (mobile, non-interactive) | `dev-mobile` |
| 全部入り (web + mobile も含む) | `dev-all` |
| アプリ単独 (例: web のみ) | `devenv up web` |
| 任意組み合わせ | `devenv up backend web` など |

> Expo の対話的 TUI（`r` でリロード、QR コード等）は devenv process では使えません。対話操作したい場合は別ターミナルで `mobile` / `mobile-ios` / `mobile-android` / `mobile-web` script を叩いてください (devenv 外で Expo TUI を直接起動)。

### `frontend/apps/` への新規アプリ追加

`devenv.nix` の `frontendApps` attrset に **1 行追加** するだけで以下が自動連動します:

- `processes.<name>` (start.enable=false で opt-in process 化)
- `scripts.dev-<name>` (= `devenv up backend storybook <name>`)
- `scripts.dev-all` の起動対象に自動追加

```nix
# devenv.nix の let block 内
frontendApps = {
  web   = { port = 3000; };
  admin = { port = 3001; };          # ← admin アプリ追加例
  mobile = {
    port = 8081;
    ready = "/status";
    exec = ''cd "$DEVENV_ROOT/frontend/apps/mobile" && exec nr start'';
  };
};
```

| key | 必須 | 既定 | 用途 |
|---|---|---|---|
| `port` | ✅ | — | ready probe で叩くポート |
| `ready` | — | `"/"` | ready probe path |
| `exec` | — | `cd frontend/apps/<name> && exec nr dev` | 起動コマンドを完全カスタマイズしたい場合のみ |

事前に `frontend/apps/<name>/package.json` に `dev` (Next.js 系) または `start` (Expo 系) script が定義されていることが前提。

### モノレポ全アプリの一括起動 (vp run、devenv 外)

```bash
frontend       # `cd frontend && vp run -r --parallel dev` (web + mobile を並列起動、重い)
```

`dev-all` は backend + storybook + 各アプリを **devenv の TUI で個別管理**。`frontend` script は **devenv 外で `vp run -r --parallel dev`** を 1 プロセスとして起動。用途で使い分け。

### Frontend Development (Mobile)

Expo の対話的 TUI が必要な場合は別ターミナルで:

```bash
mobile          # 対話的にプラットフォーム選択
mobile-ios      # iOS シミュレータ
mobile-android  # Android エミュレータ
mobile-web      # Web 版
```

### Android ネイティブビルド (`-P android` profile)

上記の `mobile-android` は **Metro を起動して既存の Expo Go / dev client に繋ぐ**だけで、
ネイティブビルドはしません。`expo run:android` や `eas build --local` のように
**手元で APK をビルドする**には JDK 17 + Android SDK + NDK が必要です。

これらは合計で数 GB あるため、**opt-in の devenv profile** にしてあります
（web / backend しか触らない開発者と CI がダウンロードしなくて済むように）。

```bash
devenv shell -P android                    # toolchain 入りの shell に入る
devenv shell -P android -- android-info    # 解決された JDK / SDK / NDK / cmake を確認

# profile 内で使える script
mobile-android-run           # expo run:android (prebuild → Gradle → adb install)
mobile-android-prebuild      # expo prebuild --platform android (CNG)
build-mobile-android-local   # eas build --platform android --local
```

実機も Android Studio のエミュレータも無い場合は、エミュレータと system image を含む
`devenv shell -P android-emulator` を使います（さらに数 GB 増えます）。

ENV profile とは直交するので `devenv shell -P android -P staging` のように併用できます。

| 同梱バージョン | 値 | 出典 |
|---|---|---|
| JDK | 17 | Expo SDK 57 / AGP 8.12 の要求 |
| compileSdk / targetSdk | 36 (+ 35 も同梱) | `react-native/gradle/libs.versions.toml` |
| build-tools | 36.0.0 | 同上 |
| NDK | 27.1.12297006 | 同上（reanimated / worklets / expo-modules-core が CMake ビルドを持つため必須） |
| CMake | 3.22.1 | AGP 8.x の既定（各ライブラリは version を明示していない） |

> nixpkgs の Android SDK は read-only な `/nix/store` 上に構成されるため、Gradle が
> 「足りないバージョンを sdkmanager で追加取得」する救済が効きません。**react-native を
> 上げたら `libs.versions.toml` を見て `devenv.nix` の `profiles.android` を必ず追従**させてください。

## Additional Commands

> 全コマンドは devenv の **scripts** (PATH 直結) または **tasks** (`devenv tasks run <name>`)。Makefile は **deprecated**。

### Code Quality Management

This project implements unified code quality management across all components (Frontend, Drizzle, Backend Python, Edge Functions).

#### Unified Commands (Recommended)

```bash
lint           # Lint all projects (auto-fix)
format         # Format all projects (auto-fix)
format-check   # Format check all projects (CI, no fix)
type-check     # Type check all projects
ci-check       # CI gate (lint + format-check + type-check)
```

#### Frontend Specific (Vite+)

```bash
lint-frontend           # vp lint + app FSD lint (auto-fix)
lint-frontend-ci        # vp lint (CI, no fix)
format-frontend         # vp fmt (auto-fix)
format-frontend-check   # vp fmt --check
type-check-frontend     # TypeScript type check
lint-fsd                # FSD boundary check (web + mobile)
```

#### Drizzle Specific (Vite+)

```bash
lint-drizzle            # vp lint (auto-fix)
lint-drizzle-ci         # vp lint (CI, no fix)
format-drizzle          # vp fmt (auto-fix)
format-drizzle-check    # vp fmt --check
```

#### Backend Python Specific (Ruff + MyPy)

```bash
lint-backend-py         # Ruff lint (auto-fix)
lint-backend-py-ci      # Ruff lint (CI, no fix)
format-backend-py       # Ruff format (auto-fix)
format-backend-py-check # Ruff format check
type-check-backend-py   # MyPy type check (strict mode)
```

#### Edge Functions Specific (Deno)

```bash
lint-functions          # Deno lint
format-functions        # Deno format (auto-fix)
format-functions-check  # Deno format check
check-functions         # Deno type check (all functions auto-detected)
```

### Development Tools

- Check Supabase status:

  ```bash
  check
  ```

- Build frontend:

  ```bash
  build-frontend
  ```

- Build storybook:

  ```bash
  build-storybook
  ```

- 外部サービス CLI（すべて devenv shell 内で PATH 上にある）:

  ```bash
  stripe listen --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhooks  # 決済 Webhook をローカル転送
  sentry-cli releases new "$(git rev-parse HEAD)"                                  # Sentry release 作成
  lk token create --join --room dev --identity me                                  # LiveKit トークン発行
  resend emails send --help                                                        # Resend（bunx 経由）
  adapty --help                                                                    # Adapty（bunx 経由）
  fal auth whoami                                                                  # fal.ai（uvx 経由。ローカル=OAuth / CI・sandbox=FAL_KEY）
  ```

### Database Operations

This project manages database schema with Drizzle ORM.

**Development (Local)**:

```bash
# Generate + Apply migration + Generate types (recommended)
devenv tasks run app:migrate-dev

# Generate + Apply migration only (no type generation)
devenv tasks run db:migrate-dev

# Push schema directly to DB (for prototyping)
drizzle-push

# Start Drizzle Studio (GUI)
drizzle-studio

# Validate schema
drizzle-validate
```

**Production (Remote)**:

```bash
# Staging environment
devenv tasks run -P staging db:migrate-deploy

# Production environment
devenv tasks run -P production db:migrate-deploy
```

**Command Usage**:

- `app:migrate-dev`: For local development. Schema changes → Generate migration → Apply → Generate types in one go
- `db:migrate-deploy`: For remote environments. Only apply existing migration files
- `drizzle-push`: Push schema directly without generating migration files (for experimentation/prototyping)

For details, see the "Drizzle Schema Management" section in `CLAUDE.md`.

### Model Generation

```bash
# Frontend Supabase types + Hey API client
devenv tasks run model:frontend

# Edge Functions Supabase types + Drizzle schema copy
devenv tasks run model:functions

# All models (frontend + functions, ordered)
devenv tasks run model:build
```

### Edge Functions

```bash
# Deploy all Edge Functions to remote project
devenv tasks run -P production deploy:functions
```

### Deployment (Remote)

Deploy Supabase resources to remote environments (staging/production):

```bash
# 1. Supabase platform settings (Config, Buckets, Functions, Secrets)
devenv tasks run -P staging deploy:supabase

# 2. DB migration
devenv tasks run -P staging db:migrate-deploy
```

**What `deploy:supabase` applies**:
- Config (Auth settings, API settings) - `supabase config push`
- Storage Buckets - `supabase seed buckets`
- Edge Functions (all functions) - `supabase functions deploy`
- Secrets - `supabase secrets set`

For details, see `.claude/skills/supabase/deploy.md`.

# Development Guidelines

## Code Quality

- **Frontend**: Vite+ — Oxlint (lint), Oxfmt (format), Vitest (test); TypeScript strict mode
- **Backend**: Ruff for linting (line length: 88), MyPy for type checking
- **Edge Functions**: Deno native tools, `npm:` prefix for dependencies (not JSR or HTTP imports)
- **UI Design (Web)**: shadcn/ui + MagicUI components (Radix UI) with TailwindCSS 4 and CSS variables
- **UI Design (Mobile)**: gluestack-ui components with NativeWind 5
- **Package Manager**: [ni](https://github.com/antfu-collective/ni) (abstraction layer using Bun internally)
- **Task Runner**: Vite Task (`vp run`) for monorepo builds

## Architecture Patterns

- **Frontend**: Feature-Sliced Design (FSD) with strict layer hierarchy (app → pages → widgets → features → entities → shared)
- **Backend**: Clean architecture with Controllers, Use Cases, Gateways, and Infrastructure
- **Database**: Multi-client architecture with proper separation of concerns

## Integrated Tools

The project includes integrations for:

- **[Next.js 16](https://nextjs.org/)**: React framework with App Router and Turbopack
- **[Expo 57](https://expo.dev/)**: React Native development platform
- **[shadcn/ui](https://ui.shadcn.com/)**: UI component library built on Radix UI (Web)
- **[MagicUI](https://magicui.design/)**: Animated UI components (Web)
- **[gluestack-ui](https://gluestack.io/)**: UI component library (Mobile)
- **[NativeWind 5](https://www.nativewind.dev/)**: TailwindCSS for React Native
- **[TailwindCSS 4](https://tailwindcss.com/)**: Utility-first CSS framework
- **[TanStack Query v5](https://tanstack.com/query)**: Server state management
- **[Zustand](https://zustand-demo.pmnd.rs/)**: Global state management
- **[next-intl](https://next-intl-docs.vercel.app/)**: Internationalization (en, ja)
- **[Supabase](https://supabase.com/)**: Authentication, database, and Edge Functions
- **[Drizzle ORM](https://orm.drizzle.team/)**: TypeScript ORM with declarative schema management
- **[FastAPI](https://fastapi.tiangolo.com/)**: Python backend framework
- **[Bun](https://bun.sh/)**: Fast package manager and JavaScript runtime
- **[Vite+](https://viteplus.dev/)**: Unified JS/TS toolchain (Oxlint / Oxfmt / Vitest / Vite Task)
- **[Docker](https://docker.com/)**: Used for Supabase local environment
- **[devenv](https://devenv.sh/)**: Nix-based development environment with process management (replaces Docker for backend/frontend services)
- **[OneSignal](https://onesignal.com/)**: Push notification service

### AI Coding Assistants

This project is optimized for major AI coding assistants:

- **[Claude Code](https://claude.com/claude-code)**: Provides detailed guidelines via `CLAUDE.md`
- **[Cursor](https://cursor.com/)**: Defines project-specific rules via `.cursorrules` file
- **[OpenAI Codex](https://openai.com/codex)**: Auto-detects `AGENTS.md`, uses `gpt-5-codex` model
  - Setup guide: `docs/codex-setup.md`
  - Config example: `.codex/config.toml.example`
- **GitHub Copilot**: Provides project context via `AGENTS.md`

Each AI assistant automatically understands the project's architecture, coding conventions, and best practices.

## Future Considerations

The following tools are being considered for implementation. アプリ側の実装はまだだが、
**CLI と Agent Skill は先に devenv / `skills-lock.json` へ導入済み**なので、着手時はすぐ動かせる。

| サービス | 用途 | CLI | Agent Skill |
|---|---|---|---|
| **[Resend](https://resend.com/)** | Email delivery service | `resend` | `resend` / `resend-cli` / `react-email` / `send-email` / `email-best-practices` / `agent-email-inbox` |
| **[Sentry](https://sentry.io/)** | Application monitoring and error tracking | `sentry-cli` | `sentry-get-started` / `sentry-instrument` / `sentry-debug-issue` / `sentry-fix-stack-traces` / `sentry-setup-releases` |
| **[Stripe](https://stripe.com/)** | Payment processing platform | `stripe` | `stripe-best-practices` / `stripe-integration` / `stripe-docs` / `upgrade-stripe` |
| **[RevenueCat](https://www.revenuecat.com/)** | Subscription management for mobile apps | 公式 CLI なし（MCP を使う） | `revenuecat` ほか 8 種 |
| **[Adapty](https://adapty.io/)** | Subscription management for mobile apps（RevenueCat の対抗馬） | `adapty` | `adapty-cli` |

> 選定理由・見送ったもの（OneSignal CLI / EAS CLI の nix 固定 / Vercel CLI）は
> [`docs/_research/2026-08-06-service-clis.md`](docs/_research/2026-08-06-service-clis.md) を参照。
