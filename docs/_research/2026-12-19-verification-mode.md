# 検証モードの移植（2026-12-19）

FDPocket の検証モード（アカウント単位で決済を Stripe のテストモードへ切り替える）を雛形へ移すための調査。
設計は `docs/designs/verification-mode.md`。

## 確認したこと

| 項目 | 結果 | 確認方法 |
|---|---|---|
| Stripe の Webhook 署名鍵 | エンドポイントごとに一意。同じエンドポイントでもテストと本番で別の鍵 | https://docs.stripe.com/webhooks |
| Stripe の API キーの接頭辞 | sandbox は `sk_test_`、本番は `sk_live_` / `rk_live_` | https://docs.stripe.com/keys |
| `stripe`（npm）の最新 | 23.4.0 | registry |
| RevenueCat の Webhook の環境 | `event.environment` = `SANDBOX` / `PRODUCTION` | https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields |
| Adapty の Webhook の環境 | `event_properties.environment` = `Sandbox` / `Production` | https://adapty.io/docs/webhook-event-types-and-fields |

## FDPocket から変えた点

| FDPocket | 雛形 | 理由 |
|---|---|---|
| `account_flags.account_id` → `accounts` | → `users` | 雛形に財布の表が無い（`tenancy` 未決定） |
| 課金が進行中の財布はフラグを変えられない | 入れていない | 課金の表が無い。足すときに追加する（設計書 §4） |
| 既定の環境は Stripe キーだけで決まる | `BILLING_ENVIRONMENT` でも決められる | モバイル決済だけのアプリは Stripe キーを持たない |
| Adapty のハンドラ内に環境の対応表 | `storeEventEnvironment` に共通化（RevenueCat も） | どちらのプロバイダを選んでも同じ判定を使う |
| Connect の接続先ごとのキー / worker 用の環境一覧 | 入れていない | 雛形に使う側が無い |
| 付け外しは管理アプリ | `verification-flag` コマンド | 雛形に管理アプリが無い |

## 未確認

- `rk_test_`（テストモードの制限付きキー）の接頭辞は公式ページに明記が無い。FDPocket と同じくテストとして扱っている。
- Context7 が接続できず、Stripe SDK の API は README と取得した型定義で確認した。
