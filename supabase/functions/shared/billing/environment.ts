/**
 * 課金の「環境」（production / sandbox）と、その環境の Stripe のキー・Webhook 署名鍵を決める唯一の場所。
 * 設計: docs/designs/verification-mode.md。使い方: .claude/skills/verification-mode/SKILL.md。
 *
 * ## 検証モード
 *
 * アカウントに検証フラグ（`account_flags` の `verification`）を付けると、その財布の決済だけが
 * sandbox（Stripe のテストモード / ストアの Sandbox 購入）で動く。本番の配備のまま、実際のお金を
 * 動かさずに決済を通しで確かめるための仕組み。
 *
 * ## 原則
 *
 * 1. **分岐するのは環境（＝キー）だけ**。価格・権利・画面・フローは環境で変えない。
 * 2. **失敗は閉じる**。必要なキーが無い・種類が違うときはエラーにする。本番の財布がテストのキーに、
 *    検証用の財布が本番のキーに「黙って」落ちることはない。
 * 3. **環境と Stripe のキーを環境変数から読むのはここだけ**
 *    （`frontend/policy/billing-environment.policy.test.ts` が検査する）。
 *
 * ## 環境変数
 *
 * | 名前 | 役割 |
 * |---|---|
 * | `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | その配備の既定の環境のもの（prd は本番、dev / stg はテスト）。 |
 * | `STRIPE_VERIFICATION_SECRET_KEY` / `STRIPE_VERIFICATION_WEBHOOK_SECRET` | 検証フラグの財布専用（**テストモード**）。既定がテストの配備では省略できる。 |
 * | `BILLING_ENVIRONMENT` | 配備の既定の環境（`production` / `sandbox`）。Stripe を使わない配備（ストア課金だけ）では必須。Stripe のキーもあるなら種類が一致していなければならない。 |
 */

import Stripe from "stripe";

export type BillingEnvironment = "production" | "sandbox";
export type EnvReader = (name: string) => string | undefined;

const readDenoEnv: EnvReader = (name) => Deno.env.get(name);

export class BillingConfigurationError extends Error {
  constructor(what: string) {
    super(`Billing configuration: ${what}`);
    this.name = "BillingConfigurationError";
  }
}

/** キーの接頭辞から環境を読む。Stripe の API キーは `sk_` / `rk_` + `live_` / `test_`。 */
function keyEnvironment(key: string | undefined): BillingEnvironment | null {
  if (!key) return null;
  if (/^(sk|rk)_live_/.test(key)) return "production";
  if (/^(sk|rk)_test_/.test(key)) return "sandbox";
  return null;
}

/**
 * この配備の既定の環境。`BILLING_ENVIRONMENT` と Stripe の既定のキーの種類から決め、
 * 両方あるなら一致を要求する。どちらからも決められなければエラー（推測しない）。
 */
export function defaultBillingEnvironment(
  read: EnvReader = readDenoEnv,
): BillingEnvironment {
  const configured = read("BILLING_ENVIRONMENT");
  if (
    configured !== undefined && configured !== "production" &&
    configured !== "sandbox"
  ) {
    throw new BillingConfigurationError(
      "BILLING_ENVIRONMENT must be production or sandbox",
    );
  }
  const key = read("STRIPE_SECRET_KEY");
  const fromKey = keyEnvironment(key);
  if (key !== undefined && !fromKey) {
    throw new BillingConfigurationError(
      "STRIPE_SECRET_KEY is not a live or test API key",
    );
  }
  if (configured && fromKey && configured !== fromKey) {
    throw new BillingConfigurationError(
      "BILLING_ENVIRONMENT must match the mode of STRIPE_SECRET_KEY",
    );
  }
  const environment = configured ?? fromKey;
  if (!environment) {
    throw new BillingConfigurationError(
      "set BILLING_ENVIRONMENT or STRIPE_SECRET_KEY",
    );
  }
  return environment;
}

/** `rpc` だけが要る（supabase-js のクライアントをそのまま渡せる。service_role で作ること）。 */
export interface RpcClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

/**
 * 財布（アカウント）の課金環境。検証フラグがあれば sandbox、無ければ配備の既定。
 * **環境を決めるのはここだけ**（ハンドラで `account_flags` を直接読まない）。
 * 読めなかったときは既定の環境へ倒さず、エラーにする。
 */
export async function billingEnvironmentOf(
  admin: RpcClient,
  accountId: string,
  read: EnvReader = readDenoEnv,
): Promise<BillingEnvironment> {
  const { data, error } = await admin.rpc("billing_environment_of", {
    p_account_id: accountId,
    p_default: defaultBillingEnvironment(read),
  });
  if (error) throw new Error(`billing_environment_of failed: ${error.message}`);
  if (data !== "production" && data !== "sandbox") {
    throw new Error("billing_environment_of returned an unexpected value");
  }
  return data;
}

/** 環境の Stripe のキー。本番は本番のキーだけ、sandbox はテストのキーだけを返す（反対のキーには落ちない）。 */
export function stripeApiKey(
  environment: BillingEnvironment,
  read: EnvReader = readDenoEnv,
): string {
  defaultBillingEnvironment(read);
  const key = read("STRIPE_SECRET_KEY");
  const fallback = keyEnvironment(key);
  if (environment === "production") {
    if (!key || fallback !== "production") {
      throw new BillingConfigurationError(
        "STRIPE_SECRET_KEY (live) is not set",
      );
    }
    return key;
  }
  const verification = read("STRIPE_VERIFICATION_SECRET_KEY");
  if (verification) {
    if (keyEnvironment(verification) !== "sandbox") {
      throw new BillingConfigurationError(
        "STRIPE_VERIFICATION_SECRET_KEY must be a test-mode key",
      );
    }
    return verification;
  }
  // 既定がテストの配備（dev / stg）では、既定のキーがそのままテストのキー。
  if (key && fallback === "sandbox") return key;
  throw new BillingConfigurationError(
    "STRIPE_VERIFICATION_SECRET_KEY is not set",
  );
}

export interface WebhookSecret {
  environment: BillingEnvironment;
  secret: string;
}

/**
 * 署名を試す鍵の一覧。検証用の鍵が設定されていなければ、テスト環境のイベントは署名で拒否される
 * （本番の署名鍵を使い回さない）。
 */
export function webhookSecrets(read: EnvReader = readDenoEnv): WebhookSecret[] {
  const fallback = defaultBillingEnvironment(read);
  const platform = read("STRIPE_WEBHOOK_SECRET");
  if (!platform) {
    throw new BillingConfigurationError("STRIPE_WEBHOOK_SECRET is not set");
  }
  const secrets: WebhookSecret[] = [{
    environment: fallback,
    secret: platform,
  }];
  const verification = read("STRIPE_VERIFICATION_WEBHOOK_SECRET");
  if (verification && verification !== platform) {
    secrets.push({ environment: "sandbox", secret: verification });
  }
  return secrets;
}

// 署名の検証にはネットワークを使わないので、API キーは要らない（形だけのダミー）。
const verifier = new Stripe("sk_test_signature_verification_only");
const cryptoProvider = Stripe.createSubtleCryptoProvider();

/**
 * Stripe の Webhook の署名を検証し、通った鍵の環境と `livemode` が一致することを確かめる。
 * 一致しないイベント（本番の署名鍵で `livemode: false` など）は偽装・設定ミスとして拒否する。
 * 戻りの `environment` で、そのイベントの処理に使うキー（`stripeApiKey`）が決まる。
 *
 * イベントを財布へ適用するときは、**現在の検証フラグを見ない**（決済後にフラグが外れると取りこぼす）。
 * 発行時に行へ記録した環境（顧客・購入の `environment`）と、ここで返す環境を突き合わせる。
 */
export async function verifyStripeWebhook(
  body: string,
  signature: string,
  secrets: WebhookSecret[] = webhookSecrets(),
): Promise<{ event: Stripe.Event; environment: BillingEnvironment }> {
  for (const entry of secrets) {
    let event: Stripe.Event;
    try {
      event = await verifier.webhooks.constructEventAsync(
        body,
        signature,
        entry.secret,
        undefined,
        cryptoProvider,
      );
    } catch (error) {
      // 署名は、設定している別の鍵のものかもしれない。それ以外の失敗は呼び出し側へ。
      if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
        continue;
      }
      throw error;
    }
    if (event.livemode !== (entry.environment === "production")) {
      throw new Error("STRIPE_WEBHOOK_ENVIRONMENT_MISMATCH");
    }
    return { event, environment: entry.environment };
  }
  throw new Error("STRIPE_WEBHOOK_SIGNATURE_INVALID");
}

/**
 * Checkout Session の環境。Stripe の ID の接頭辞（`cs_test_` / `cs_live_`）が正で、推測しない。
 * 決済後の着地ページは、ログイン中の財布ではなくセッション自身の環境のキーで照会する。
 */
export function checkoutSessionEnvironment(
  sessionId: string,
): BillingEnvironment | null {
  if (/^cs_live_[A-Za-z0-9]+$/.test(sessionId)) return "production";
  if (/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) return "sandbox";
  return null;
}

// RevenueCat は `event.environment` に `SANDBOX` / `PRODUCTION`、
// Adapty は `event_properties.environment` に `Sandbox` / `Production` を入れる。
const STORE_EVENT_ENVIRONMENTS: Record<string, BillingEnvironment> = {
  SANDBOX: "sandbox",
  PRODUCTION: "production",
  Sandbox: "sandbox",
  Production: "production",
};

/**
 * ストア課金（RevenueCat / Adapty）の Webhook イベントの環境。知らない値は null（400 で拒否する）。
 *
 * 受けるのは、これが財布の環境（`billingEnvironmentOf`）と一致するイベントだけ。一致しなければ
 * 権利を付与せず、記録して 200 を返す（本番の財布にテスト購入が入らない・その逆も無い）。
 */
export function storeEventEnvironment(
  value: unknown,
): BillingEnvironment | null {
  return typeof value === "string" &&
      Object.hasOwn(STORE_EVENT_ENVIRONMENTS, value)
    ? STORE_EVENT_ENVIRONMENTS[value]
    : null;
}
