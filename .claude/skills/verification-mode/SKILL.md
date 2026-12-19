---
name: verification-mode
description: 検証モード（アカウントに検証フラグを付けると、その財布の決済だけ Stripe のテストモード / ストアの Sandbox 購入で動く仕組み）の正本。決済・課金・サブスク・Webhook（Stripe / RevenueCat / Adapty）を実装する、Checkout を作る、Stripe のキーや Webhook 署名鍵を読む、課金の表を設計する、といった作業では必ず最初に起動する。「検証モード」「検証フラグ」「決済のデバッグ」「本番でテスト決済したい」「テストカードで通したい」「Sandbox 購入を試したい」「verification-flag」「本番キーとテストキーの切り替え」「livemode」「Webhook の署名が通らない」といった話題も対象。ユーザーが機能名を出していなくても、決済のコードを 1 行でも足すなら対象（キーを別の場所で読むと、検証用ユーザーの決済が本番に飛ぶ）。
---

# 検証モード

設計と理由は `docs/designs/verification-mode.md`。ここは**使い方と、課金を実装するときの約束**。

検証フラグの付いたアカウント（請求先の財布）の決済は sandbox で、それ以外は配備の既定の環境で動く。
**変わるのは環境（キー）だけ**。検証用の価格・画面・分岐を足さない。

## 付け外し

```bash
verification-flag on  user@example.com --reason "サブスク更新の通し確認"
verification-flag off user@example.com --reason "確認が終わった"
verification-flag list
```

- 理由は必須。`--by` を省くと実行者は `cli:$USER`。
- リモートは接続先を `MIGRATE_POSTGRES_URL` で渡す（`db:migrate-deploy` と同じ。`.claude/rules/database.md`）。
  **本番・staging への実行はユーザーの承認が要る**（AI は承認なしに実行しない）。
- 管理画面を作るなら、service_role で `set_account_verification(account_id, enabled, set_by, reason)` を呼ぶ。
  表（`account_flags`）を直接書かない。

## 環境変数（読むのは `supabase/functions/shared/billing/environment.ts` だけ）

| 変数 | 内容 |
|---|---|
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | 配備の既定。キーの種類（live / test）が既定の環境になる |
| `STRIPE_VERIFICATION_SECRET_KEY` / `STRIPE_VERIFICATION_WEBHOOK_SECRET` | 本番の配備にだけ置く、検証フラグ用の**テストモード**のキーと署名鍵 |
| `BILLING_ENVIRONMENT` | Stripe を使わない配備（モバイル決済だけ）で必須。`production` / `sandbox` |

- 置き場所は Doppler（Edge Functions の secrets へ届く）。名前は予約 prefix に当たらない（`env-naming.md`）。
- 検証用の Webhook 署名鍵は、Stripe の**テストモード側**で本番と同じ URL を登録して得る。
- 無い・種類が違うときはエラーになる。反対の環境へ落とす処理を足さない。

## Stripe の実装の約束

```ts
import { billingEnvironmentOf, stripeApiKey, verifyStripeWebhook } from "../shared/billing/environment.ts";

// 購入を始める（Checkout）
const environment = await billingEnvironmentOf(admin, accountId); // admin = service_role のクライアント
const stripe = new Stripe(stripeApiKey(environment));
// → 顧客・購入の行に environment を記録してから Session を発行する

// Webhook（同じ URL で本番とテストの両方を受ける）
const { event, environment } = await verifyStripeWebhook(await req.text(), req.headers.get("stripe-signature") ?? "");
// → 対象の行の environment と一致するものだけ適用する
```

1. `accountId` は JWT から解決した請求先。body の値を使わない。
2. 環境は**発行時に 1 回**決めて行に記録する。Webhook・更新・返金は行の `environment` を使い、フラグを読み直さない。
3. Stripe Customer は財布 × 環境で 1 つ（テストモードの Customer ID は本番キーでは存在しない）。
4. `constructEvent` を直接呼ばない。`Deno.env.get("STRIPE_…")` を他で書かない（policy テストが落とす）。
5. 戻り URL の `session_id` は `checkoutSessionEnvironment` で環境を確かめてから、その環境のキーで取得する。

## モバイル決済（RevenueCat / Adapty）の実装の約束

ストア課金にサーバー側のキー切り替えは無い。Sandbox かどうかは端末（Sandbox Apple ID / ライセンステスター）で決まる。

```ts
const eventEnvironment = storeEventEnvironment(payload.event.environment); // Adapty は event_properties.environment
if (eventEnvironment === null) return new Response("unknown environment", { status: 400 });
if (eventEnvironment !== await billingEnvironmentOf(admin, accountId)) {
  // 付与しない。再送させないため 200 で返し、無視したことをログに残す
}
```

- 検証フラグの無い財布に Sandbox 購入で権利を付けない。検証中の財布に本番購入を混ぜない。
- 審査用アカウント（`store-review.md`）は審査担当者が Sandbox で購入するので、**検証フラグを付けておく**。

## 課金の表を足すとき（`mode: product`）

- 顧客・購入・契約の行に `environment` 列。集計は `production` だけを数える。
- `set_account_verification` に「有効な契約・未完了の購入がある財布は変更できない」検査を足し、pgTAP に追加する。
- 組織が請求先なら、`account_flags.account_id` の参照先・ロック対象・`my_verification_accounts` の範囲を請求先の表へ変える。

## 画面

`fetchVerificationAccountIds(supabase)`（`@workspace/app/entities/user`）が、本人の検証中の財布の ID を返す。
検証モード中は画面に分かる表示を出す（本番に見えたままテスト決済になるのを防ぐ）。文言は i18n、UI は Storybook。

## テスト

| 対象 | コマンド |
|---|---|
| 表と関数の権限・挙動（`supabase/tests/account_verification.sql`） | `test-db` |
| 環境とキーの解決（`environment.test.ts`） | `test-functions shared/billing/` |
| 付け外しの引数 / 取得関数 / 「読むのは 1 か所」 | `test-drizzle` / `test-frontend` |
