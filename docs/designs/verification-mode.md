# 検証モード（アカウント単位で決済だけ sandbox に切り替える）

本番の配備のまま、**特定のアカウントの決済だけ**を Stripe のテストモード / ストアの Sandbox 購入で動かす仕組み。
決済の通し確認（購入 → Webhook → 権利付与 → 解約・返金）を、本番のデータと画面のまま、実際の課金なしで行うために使う。

雛形に入っているのは**土台**で、Checkout / Webhook の Edge Function と課金の表は各アプリが足す
（手順は `.claude/skills/verification-mode/SKILL.md`）。調査の記録は `docs/_research/2026-12-19-verification-mode.md`。

## 1. 原則

| # | 原則 | 理由 |
|---|---|---|
| 1 | **分岐するのは環境（＝キー）だけ**。価格・権利・画面・コードの経路は変えない | 検証用の経路を別に作ると、確認したものと本番で動くものが別物になる |
| 2 | 環境は**請求先の財布（アカウント）**で決める。操作している人ではない | 組織が請求先のとき、メンバーごとに環境が割れると Customer が 2 つできる |
| 3 | **失敗は閉じる**。キーが無い・種類が違う・環境が分からないときはエラー | 反対の環境へ黙って落ちると「検証のつもりが本番課金」になる |
| 4 | 環境は**発行時に確定して行に記録**する。Webhook の適用時に現在のフラグを見ない | 購入の途中でフラグが変わっても、その購入は発行時の環境で完結させる |
| 5 | Webhook は同じ URL で受け、**署名鍵を順に試して通った鍵の環境**を採る。`livemode` と一致しなければ拒否 | Stripe の署名鍵はエンドポイントごと・モードごとに別（§5） |
| 6 | キーと環境を環境変数から読むのは **1 ファイルだけ** | 2 か所目ができた時点で原則 3 が守れなくなる。静的テストが固定する |

## 2. 構成

| 層 | 置き場所 | 役割 |
|---|---|---|
| 表 | `drizzle/schema/account-flags.ts` | `account_flags(account_id, flag, reason, set_by, created_at)`。行の有無がフラグ。RLS 有効・ポリシー無し・クライアント権限無し |
| DB 関数 | `drizzle/config/post-migration/10_verification.sql` | `billing_environment_of`（service_role）/ `set_account_verification`（service_role）/ `my_verification_accounts`（authenticated） |
| 環境とキーの解決 | `supabase/functions/shared/billing/environment.ts` | 下表 |
| 付け外し | `verification-flag`（`drizzle/scripts/verification-flag.ts`） | `on` / `off <email> --reason` / `list` |
| 画面向けの取得 | `@workspace/app/entities/user` の `fetchVerificationAccountIds` | 本人が検証モードかを返す。バッジの UI は各アプリ |
| 固定するテスト | `supabase/tests/account_verification.sql` / `environment.test.ts` / `frontend/policy/billing-environment.policy.test.ts` | 権限の境界 / 解決の規則 / 「読むのは 1 か所」 |

`environment.ts` の公開関数:

| 関数 | 用途 |
|---|---|
| `billingEnvironmentOf(admin, accountId)` | 財布の環境（`production` / `sandbox`）。購入を**始める**ときに 1 回だけ呼ぶ |
| `stripeApiKey(environment)` | その環境の Stripe キー |
| `verifyStripeWebhook(body, signature)` | 署名検証 + 環境の確定（`{ event, environment }`） |
| `checkoutSessionEnvironment(sessionId)` | `cs_live_` / `cs_test_` から環境を読む（戻り URL の検証用） |
| `storeEventEnvironment(value)` | RevenueCat（`SANDBOX` / `PRODUCTION`）・Adapty（`Sandbox` / `Production`）の Webhook の環境を正規化。未知の値は `null` |
| `defaultBillingEnvironment()` | 配備の既定の環境 |

## 3. 決めたこと

- **財布 = `users`**（雛形は `tenancy` 未決定のため個人）。組織が請求先のアプリは `account_id` の参照先と
  `set_account_verification` のロック対象、`my_verification_accounts` の返す範囲を請求先の表に合わせて変える。
- **配備の既定の環境**は `STRIPE_SECRET_KEY` の種類（`sk_live_` / `rk_live_` → production、`sk_test_` / `rk_test_` → sandbox）
  で決まる。Stripe を使わない配備（モバイル決済だけ）は `BILLING_ENVIRONMENT`（`production` / `sandbox`）で宣言する。
  両方あるなら一致が必須。どちらも無ければエラー。
- **検証用のキーは別の環境変数**（`STRIPE_VERIFICATION_SECRET_KEY` / `STRIPE_VERIFICATION_WEBHOOK_SECRET`）で、
  テストモードのキーしか受け付けない。既定がテストモードの配備（dev / staging）では既定のキーで sandbox を賄う。
- **ストア課金（RevenueCat / Adapty）にキーの切り替えは無い**。Sandbox で買うかどうかは端末側（Sandbox Apple ID /
  ライセンステスター）で決まるので、サーバーは **Webhook の環境と財布の環境が一致するイベントだけを適用**する。
  これで「本番の財布に Sandbox 購入で権利が付く」と「検証中の財布に本番購入が混ざる」の両方を止める。
- **フラグはクライアントから読み書きできない**。本人に見せるのは `my_verification_accounts()` だけ。
- **付け外しには運営者と理由が必須**で、行に残す。履歴（外した記録）は持たない（必要になったら監査表を足す）。
- 入れなかったもの: Stripe Connect の接続先ごとのキー、管理画面、バッジの UI、課金の表。

## 4. 課金の表を足すときに必ず入れること（雛形には無い）

1. 顧客・購入・契約の行に `environment` 列（`production` / `sandbox`）。Stripe Customer は**財布 × 環境**で一意。
2. 購入の開始は「財布の行を共有ロック → `billingEnvironmentOf` → 行に環境を記録 → その環境のキーで発行」。
3. Webhook は `verifyStripeWebhook` の `environment` と、対象の行の `environment` が一致するものだけ適用。
4. `set_account_verification` に「有効な契約・未完了の購入がある財布は変更できない」検査を足す。
5. 売上・使用量の集計は `environment = 'production'` だけを数える。

## 5. 一次情報

| 事実 | 出典 |
|---|---|
| Webhook の署名鍵はエンドポイントごとに一意で、同じエンドポイントでもテストと本番で別 | https://docs.stripe.com/webhooks （署名の検証） |
| API キーの接頭辞（`sk_test_` / `sk_live_` / `rk_live_`） | https://docs.stripe.com/keys |
| RevenueCat の Webhook は `event.environment` に `SANDBOX` / `PRODUCTION` | https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields |
| Adapty の Webhook は `event_properties.environment` に `Sandbox` / `Production` | https://adapty.io/docs/webhook-event-types-and-fields |
| SDK は `stripe`（npm）`^23.4.0`。署名検証は `constructEventAsync` + `createSubtleCryptoProvider`（Deno は Web Crypto が非同期のため） | `supabase/functions/deno.json` / SDK の型定義 |
