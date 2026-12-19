# Skills-First Policy

**MANDATORY / NON-NEGOTIABLE**: 調査・実装・レビュー・デバッグ等、**あらゆるタスクを開始する前に、必ず利用可能な Skill を確認**し、該当するものがあれば**そのタスクの最初の行動として `Skill` ツールで起動**すること。

このリポジトリには Next.js / Supabase / Drizzle / FSD / shadcn / gluestack / Better Auth / Stripe / Resend / Maestro / LangChain / TanStack Query 等、**広範な技術スタックに対応した Skill が多数登録されている**。これらを活用せずに推測・記憶ベースで実装を進めることは禁止する。

## いつ Skill を確認するか

以下のすべての場面で、**作業を始める前**に Skill 一覧を確認すること:

| 場面 | 例 |
|---|---|
| 新規実装 | 認証フロー、決済導線、メール送信、UI コンポーネント、API ルート等 |
| 既存コードの改修・リファクタ | パフォーマンス改善、レンダリング最適化、コード整理 |
| 調査タスク | 「〜の使い方を調べて」「〜は何が原因か」 |
| デバッグ | プロセス起動失敗、Supabase 接続エラー、ハイドレーション、型エラー等 |
| 設定・セットアップ | Tailwind / NativeWind、認証プラグイン、CI/CD ワークフロー、テスト設定 |
| レビュー | UI レビュー、セキュリティレビュー、PR レビュー |
| アーキテクチャ判断 | FSD のレイヤー配置、モノレポ構成、状態管理方針 |

## 作業開始前のフロー（必須）

```
1. ユーザー指示を受ける
2. システムプロンプト内の available skills 一覧を確認
3. 該当 / 関連する Skill を特定
   ├─ 完全一致あり    → 最初に Skill ツールで起動
   ├─ 部分一致あり    → 関連 Skill を起動して指針を取り込む
   └─ 該当なし        → CLAUDE.md / .claude/rules/ / .claude/skills/ を参照
4. Skill のガイダンスに従って作業を進める
5. それでも情報が足りなければ Context7 MCP / WebSearch / WebFetch で公式ドキュメントを参照
```

> **注**: Skill 一覧は `system-reminder` でセッション開始時に提示される。一覧の更新があればその時点で再確認する。`find-skills` Skill を使えば特定の用途に合った Skill を検索できる。

## 主要トリガーと対応 Skill（参考表）

ユーザーの指示に以下のキーワードが含まれていたら、**まず対応 Skill を起動**することを検討する。完全な一覧はセッション冒頭の available skills を参照のこと。

| キーワード / 文脈 | 起動候補 Skill |
|---|---|
| Supabase / RLS / Auth / Storage / Edge Functions | `supabase`, `supabase-postgres-best-practices`, `rls`, `supabase-config`, `pgtap` |
| 画像を表示する / アバター / サムネイル / OGP 画像 / 画像アップロード後の表示 / 「画像が重い」 | **まず `.claude/rules/storage-images.md`**（Storage の画像は必ず transform 経由・`SupabaseImage` 必須）+ `supabase` |
| 動画を扱う / 動画をアップロードさせる / 動画一覧・フィード / 再生画面 / サムネイル・ポスター画像 / フレーム抽出 / ffmpeg / 「動画一覧が黒い箱になる」「動画で通信量が増えた」 | **まず `.claude/rules/video-thumbnails.md`**（サムネイル必須。生成は backend-py コンテナ + ffmpeg。**Edge Functions では実現不可**）+ `.claude/rules/storage-images.md` + `vercel-deploy`（コンテナ） |
| ログイン / サインアップ / 認証を作る / OTP / マジックリンク / パスワード再設定 / メールアドレス変更 / アカウント設定画面 | **まず `.claude/rules/auth.md`**（Mobile はメール+パスワード必須・OTP のみ禁止、再設定導線は必須）+ `mobile-uiux`（入力属性・キーボード回避）+ `supabase` |
| フォーム / 入力欄を作る / `TextInput` / `<input>` / `<textarea>` を足す / 検索バー / チャット入力 / 設定画面 / モバイル画面全般 / レスポンシブ / 「入力欄がキーボードに隠れる」「送信ボタンが押せない」「1 回目のタップが効かない」「Android だけ挙動が違う」「下部バーがキーボードの裏に入る」「小さくてタップしづらい」「セーフエリアがおかしい」 | **`mobile-uiux`（自作。正本）** + `.claude/rules/mobile-uiux.md` + `.claude/rules/form-controls.md`。Mobile は `gluestack`、Web は `shadcn` も併せて起動 |
| Cloudflare / Workers / D1 / R2 / KV / Durable Objects / エッジで動かす / 子システム / Supabase と Cloudflare の分担 / Cloudflare だけで安く速く出す / テナントごとに DB / `cf` CLI | **まず `.claude/rules/platform.md`**（`PROJECT.md` の `platform` で置き場が決まる）+ `cloudflare-stack`（自作）+ `cloudflare` / `workers-best-practices` / `cf-cli`。状態を持つ処理は `durable-objects` / `agents-sdk`、Web を載せるなら `frameworks-on-cloudflare` / `nextjs-on-cloudflare` |
| 独自ドメインを取る / ドメインの空き確認 / 年間◯円以下のドメイン / Worker にカスタムドメインを付ける / 公開 URL を決める | `cloudflare-domain`（自作。Registrar API・購入は承認制）+ `cloudflare-stack` |
| MCP サーバ (Edge Functions) / BYO MCP / Streamable HTTP / Hono MCP | `edge-functions-mcp` |
| Next.js / App Router / Server Components / Cache | `nextjs`, `next-best-practices`, `next-cache-components`, `next-upgrade` |
| Drizzle / スキーマ / マイグレーション | `drizzle` |
| FSD / レイヤー / スライス | `fsd`, `feature-sliced-design` |
| モノレポ / Bun workspace / packages 追加 / パッケージ間の依存 | `monorepo`（本リポジトリ規約。タスク実行は Vite+ の `vp run`） |
| デザインシステム / トークン / Web と Native で UI を揃える / デスクトップ対応 | `monorepo`（`design-system.md`）, `shadcn`（公式）, `gluestack` |
| Vercel 連携 / デプロイ / 本番に出す / Vercel project 作成 / rootDirectory / 15000 files エラー | `vercel-deploy`（自作） |
| **デスクトップアプリを配布する / dmg・exe を配りたい / インストーラ / 自動更新 / アップデート通知 / ダウンロードページ / 署名・公証（notarize）/ SmartScreen の警告 / 「更新が届かない」** | **`desktop-release`（自作。配布と自動更新の正本。鍵と endpoint は永続）** + `tauri`（実装）。手順の正本は `docs/desktop/release-runbook.md` |
| デスクトップアプリ / Tauri / ネイティブアプリにしたい / Electron / invoke / ウィンドウサイズ / Rust から値を取りたい | `tauri`（自作） |
| **強制アップデート / 推奨アップデート / 最小サポートバージョン / 古いアプリを使わせたくない / 更新を必須にしたい / 起動時にストアへ飛ばす / バージョンチェック / in-app updates / 「不具合版を回収したい」「アップデートを促したい」** | **`app-update`（自作。判断の正本。フェイルオープンが不変条件）** + `mobile-release`（公開状態の確認）。運用手順は `docs/mobile/app-update-runbook.md` |
| リリース / TestFlight / Play ストア / EAS ビルド / アプリを提出 / ストア配信 / **審査に出す / 公開する / 段階的に配る / ロールアウトを止める / 審査を取り下げる / リリースの状況を見る / アップロードしたのに配布されない** | `mobile-release`（自作。**アップロード後の配布・審査提出・ロールアウトまで**）, `expo-deployment`, `expo-cicd-workflows`。手順の正本は `docs/store/release-runbook.md` |
| ストアのスクショ / 掲載画像 / ASO の画像 / フィーチャーグラフィック / iPad の掲載画像 | `store-screenshots`（自作） |
| 掲載文 / ストアの説明文 / キーワード / 審査に落ちた / 課金商品を作る / サブスク商品 / 無料トライアル | `mobile-release`（§6.6）+ `.claude/rules/store-review.md` + `docs/store/` |
| マイクロフロントエンド / multi-zones / microfrontends.json / @vercel/microfrontends / 単一ドメイン合成 / パスルーティング | `vercel-microfrontends`（公式）, `monorepo` |
| Python モノレポ / uv workspace / backend-py の apps・packages / src-layout / MCP サーバ追加 | `python-monorepo` |
| shadcn/ui / TailwindCSS | `shadcn`, `shadcn-ui`, `web-design-guidelines`, `frontend-design` |
| gluestack / NativeWind / Expo / RN | `gluestack`（本リポジトリ規約）, `gluestack-ui-v5`（公式）, `building-native-ui`, `vercel-react-native-skills`, `use-dom`, `expo-deployment`, `expo-dev-client`, `upgrading-expo`, `expo-cicd-workflows`, `expo-tailwind-setup`, `expo-api-routes` |
| TanStack Query | `tanstack-query` |
| 状態管理 / 取得 (web) | `data-fetching` |
| 状態管理 / 取得 (mobile) | `native-data-fetching` |
| Better Auth | `better-auth-best-practices`, `email-and-password-best-practices`, `two-factor-authentication-best-practices`, `organization-best-practices`, `better-auth-security-best-practices`, `create-auth-skill`, `Better Auth Best Practices` |
| **検証モード / 検証フラグ / 決済のデバッグ / 本番でテスト決済したい / Sandbox 購入を試す / Stripe のキー・Webhook 署名鍵を読む / 課金の Webhook を書く** | **`verification-mode`（自作。決済のコードを足すなら常に対象）** + 各決済の Skill。設計は `docs/designs/verification-mode.md` |
| Stripe / 決済 / サブスク | `stripe-integration`, `stripe-best-practices`, `stripe-docs`, `upgrade-stripe` |
| モバイル課金 / アプリ内課金 / IAP / paywall / RevenueCat | `revenuecat`, `integrate-revenuecat`, `create-revenuecat-project`, `revenuecat-paywall`, `revenuecat-purchase-flow`, `revenuecat-entitlements-gate`, `revenuecat-identify-user`, `revenuecat-testing-setup`, `revenuecat-troubleshoot` |
| モバイル課金 / Adapty | `adapty-cli` |
| Sentry / 監視 / エラートラッキング / source map / release | `sentry-get-started`, `sentry-instrument`, `sentry-debug-issue`, `sentry-fix-stack-traces`, `sentry-setup-releases` |
| プッシュ通知 / push notification / 通知が届かない / 購読許可 / OneSignal | `onesignal`（自作） |
| ビデオ通話 / 音声通話 / WebRTC / 音声エージェント / 画面共有 / LiveKit | `livekit`（自作） |
| 画像生成 / 画像編集 / 背景除去 / 動画生成 / 音声合成（読み上げ・ナレーション）/ 効果音・BGM / 文字起こし / 3D 生成 / LoRA 学習 / text-to-image / GPU 推論 / Flux / fal.ai | `fal`（自作。**モデル選定の判断軸つき。画像生成の既定は `openai/gpt-image-2`**） |
| Resend / メール送信 / Webhook | `resend`, `resend-cli`, `send-email`, `react-email`, `email-best-practices`, `agent-email-inbox` |
| LangChain / LangGraph / LangSmith / エージェント | `langchain` |
| **AI エージェント / LLM の出力で分岐・ループする / 意図分類・ルーティング / 出力から値を取り出す** | **まず `.claude/rules/llm-agent-control.md`**（正規表現・文字列パースで LLM の判断を代替しない。Structured Output とツール呼び出しで受け取る）+ `langchain` / `langchain-fundamentals` / `langgraph-fundamentals` |
| LLM を呼ぶ機能全般（チャット / 要約 / RAG / 埋め込み / 画像・音声・動画生成）/ トークン使用量 / コスト集計 / 従量課金 / プラン上限 / 「AI が高い」 | `ai-usage-metering`（自作。**モデル呼び出しが増えるなら常に対象**）+ 実装先の Skill（`langchain` / `fal` / `edge-functions-mcp` 等） |
| Storybook | `storybook` |
| Maestro / E2E | `maestro` |
| 単体テスト (Python) | `python-testing` |
| FastAPI / backend-py / API ルーティング・Pydantic | `fastapi`, `python-monorepo` |
| 開発チェック / CI 通し | `dev-check` |
| ロギング | `logger` |
| 日時処理 / タイムゾーン | `datetime` |
| シードデータ | `seed` |
| Hey API / OpenAPI クライアント生成 | `hey-api` |
| デバッグ手順 (devenv / Supabase) | `debugging` |
| Doppler / シークレット管理 / secret manager / .env 暗号化 / トークン取り扱い | `doppler` |
| 多言語対応 / next-intl | `i18n` |
| Figma 連携 | `figma:figma-*` |
| **UI を新しく作る / デザインを決める**（画面設計・配色・タイポ・スタイル選定） | **`ui-ux-pro-max`**（起点。検索可能な UI データ）→ `frontend-design`（意匠の作り込み）。Web は `shadcn`、Mobile は `gluestack` も併せて起動 |
| **既存 UI を直す / 整える / レビューする**（「なんかダサい」「余白がバラバラ」「デザインが崩れてる」「UI レビューして」） | **`baseline-ui`**（間隔・階層・タイポの整地）/ **`improve-ui`**（監査 → 改善計画。read-only）/ **`web-design-guidelines`**（Web Interface Guidelines 準拠チェック） |
| **アクセシビリティ / a11y / WCAG / スクリーンリーダー / キーボード操作 / コントラスト** | **`accessibility`**（addyosmani。WCAG 2.2 監査）+ `web-design-guidelines` |
| **表示が遅い / Core Web Vitals / LCP / INP / CLS / レイアウトシフト / バンドルサイズ** | **`core-web-vitals`** / **`performance`**（addyosmani。Lighthouse 由来）+ `vercel-react-best-practices`（React 層） |
| **アニメーションがカクつく / スクロール連動 / blur が重い** | **`fixing-motion-performance`** |
| **ページ遷移アニメーション / 共有要素アニメーション / View Transition** | **`vercel-react-view-transitions`** + `.claude/rules/page-navigation.md` |
| コンポーネント API 設計 / boolean prop が増えすぎた / 再利用可能な UI の設計 | `vercel-composition-patterns` |
| UI 一般 / React・Next の性能 | `vercel-react-best-practices`, `modern-web-guidance` |
| PR レビュー / セキュリティレビュー | `review`, `security-review` |
| シンプル化 | `simplify` |
| Skill / 設定の作成・拡張 | `skill-creator`, `find-skills`, `update-config`, `keybindings-help`, `fewer-permission-prompts` |

> 上の表は静的な参考にすぎない。**正本はセッション冒頭の `system-reminder` に提示される available skills**。表に載っていない Skill が存在する可能性があるため、必ず一覧を直接確認すること。

## 起動方法

```
Skill ツールを呼び出す:
  - skill: Skill 名（available skills に記載されたとおり、`/` を付けない）
  - args:  必要に応じて引数を渡す
```

ユーザーが `/skill-name` 形式で明示的に指定した場合も Skill ツール経由で起動する。**事前に Skill 一覧に含まれていないものを推測で叩いてはならない**。

## 禁止事項

**NEVER**:
- Skill 一覧を確認せずに調査・実装を開始する
- 「自分の知識で十分」「以前似たことをやった」という理由で Skill を飛ばす
- Skill が示すワークフロー・配置規約・チェックリストを無視して独自実装する
- ユーザーの指示に該当 Skill がある状態で、Skill を起動せずに `Bash` / `Edit` / `Write` を先に動かす

```
# ❌ NG: Supabase 関連の作業を Skill 確認なしに始める
ユーザー: 「RLS ポリシーを users テーブルに追加して」
Claude: → いきなり drizzle/schema/users.ts を編集

# ✅ OK: 先に Skill を起動して指針を確認
ユーザー: 「RLS ポリシーを users テーブルに追加して」
Claude: → `rls` Skill を起動 → `supabase` Skill を確認 → ガイダンスに従って drizzle/schema を編集
```

## 既存の Research-First / Command ポリシーとの関係

| ポリシー | 役割 |
|---|---|
| **`skills-first.md`（このファイル）** | **最初**: タスク開始時に該当 Skill を起動 |
| `.claude/rules/minimal-implementation.md` | Skill / 公式ドキュメントで確認した**最小の実装**を選ぶ（既存資産 → 標準機能 → マネージド → 実績ある OSS → スクラッチ） |
| `.claude/rules/research.md` | Skill で足りない部分を Context7 MCP / WebSearch / WebFetch で補完 |
| `.claude/rules/commands.md` | コマンド実行時は devenv の scripts / tasks を使用 |
| `.claude/rules/mobile-uiux.md` | モバイル UI/UX の不変条件（キーボード回避・セーフエリア・入力属性・タップ標的） |
| `.claude/rules/mcp-supabase.md` | Supabase インフラ操作は `supabase` / `supabase-prod` MCP |
| `.claude/rules/mcp-doppler.md` | Doppler シークレットの読み書きは `doppler` MCP（書込はフェーズ制: 初期構築=full / 本番=prd 承認制・値の露出禁止） |
| `.claude/rules/env-naming.md` | 環境変数・シークレットの命名（`GITHUB_`/`SUPABASE_`/`VERCEL_` prefix の登録禁止・Supabase env は PF が注入） |

**起動順は: Skill → Research（公式ドキュメント） → 実装（devenv コマンド / MCP） → All Green 確認**。

## なぜこのポリシーが必要か

1. **整合性**: Skill には本リポジトリのアーキテクチャ・規約（FSD、devenv、Supabase-first、TDD、エラーハンドリング、i18n 等）に揃った最新の指針が組み込まれている
2. **再現性**: 同じタスクを違うセッションでやっても同じ Skill が同じ判断軸を提供する
3. **最新性**: Skill は Context7 などと連携し、ライブラリの最新 API に追従する
4. **重複防止**: 既存 Skill のワークフローを使えば独自実装やコード重複を避けられる
5. **ユーザー意図との整合**: ユーザーがプロジェクトに登録した Skill は「この方針で進めてほしい」というユーザー要望そのもの

## 強制事項

このポリシーは**交渉の余地なし**。Skill を確認せずに作業を開始した実装は**やり直し**となる。
