/**
 * 課金の環境（production / sandbox）と、Stripe のキー・Webhook 署名鍵の解決（`environment.ts`）。
 * お金に関わる境界なので、「検証フラグの財布だけがテストのキーを使う」「本番の財布が黙って
 * テストのキーに落ちない（逆も）」を網羅する。設計: docs/designs/verification-mode.md。
 *
 * Webhook の署名は Stripe SDK で本物の HMAC を作って検証する（署名検証をモックしない）。
 */

import { assertEquals, assertRejects, assertThrows } from "@std/assert";
import Stripe from "stripe";
import {
  BillingConfigurationError,
  billingEnvironmentOf,
  checkoutSessionEnvironment,
  defaultBillingEnvironment,
  type EnvReader,
  type RpcClient,
  storeEventEnvironment,
  stripeApiKey,
  verifyStripeWebhook,
  type WebhookSecret,
  webhookSecrets,
} from "./environment.ts";

const LIVE = "sk_live_" + "a".repeat(24);
const LIVE_RK = "rk_live_" + "b".repeat(24);
const TEST = "sk_test_" + "c".repeat(24);
const TEST_RK = "rk_test_" + "d".repeat(24);
const WH_LIVE = "whsec_live_" + "e".repeat(24);
const WH_TEST = "whsec_test_" + "f".repeat(24);

function reader(values: Record<string, string>): EnvReader {
  return (name) => values[name];
}

// ---------------------------------------------------------------- 既定の環境

Deno.test("既定の環境は Stripe のキーの接頭辞で決まる", () => {
  for (
    const [key, expected] of [
      [LIVE, "production"],
      [LIVE_RK, "production"],
      [TEST, "sandbox"],
      [TEST_RK, "sandbox"],
    ] as const
  ) {
    assertEquals(
      defaultBillingEnvironment(reader({ STRIPE_SECRET_KEY: key })),
      expected,
    );
  }
});

Deno.test("Stripe を使わない配備（モバイル決済だけ）は BILLING_ENVIRONMENT で決まる", () => {
  assertEquals(
    defaultBillingEnvironment(reader({ BILLING_ENVIRONMENT: "production" })),
    "production",
  );
  assertEquals(
    defaultBillingEnvironment(reader({ BILLING_ENVIRONMENT: "sandbox" })),
    "sandbox",
  );
});

Deno.test("どちらも無い・形が不明なら既定の環境は決められない（推測しない）", () => {
  const cases: Record<string, string>[] = [
    {},
    { STRIPE_SECRET_KEY: "whsec_x" },
    { STRIPE_SECRET_KEY: "sk_x" },
    { BILLING_ENVIRONMENT: "staging" },
    { BILLING_ENVIRONMENT: "" },
  ];
  for (const values of cases) {
    assertThrows(
      () => defaultBillingEnvironment(reader(values)),
      BillingConfigurationError,
    );
  }
});

Deno.test("BILLING_ENVIRONMENT と Stripe のキーの種類は一致していなければならない", () => {
  assertEquals(
    defaultBillingEnvironment(
      reader({ STRIPE_SECRET_KEY: LIVE, BILLING_ENVIRONMENT: "production" }),
    ),
    "production",
  );
  assertThrows(
    () =>
      defaultBillingEnvironment(
        reader({ STRIPE_SECRET_KEY: LIVE, BILLING_ENVIRONMENT: "sandbox" }),
      ),
    BillingConfigurationError,
  );
  assertThrows(
    () =>
      defaultBillingEnvironment(
        reader({ STRIPE_SECRET_KEY: TEST, BILLING_ENVIRONMENT: "production" }),
      ),
    BillingConfigurationError,
  );
});

// ---------------------------------------------------------------- 財布の環境

function rpcClient(
  result: { data: unknown; error: { message: string } | null },
): RpcClient & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    rpc(fn, args) {
      calls.push([fn, args]);
      return Promise.resolve(result);
    },
  };
}

Deno.test("財布の環境は DB（billing_environment_of）に配備の既定を渡して決める", async () => {
  const client = rpcClient({ data: "sandbox", error: null });
  assertEquals(
    await billingEnvironmentOf(
      client,
      "account-1",
      reader({ STRIPE_SECRET_KEY: LIVE }),
    ),
    "sandbox",
  );
  assertEquals(client.calls, [[
    "billing_environment_of",
    { p_account_id: "account-1", p_default: "production" },
  ]]);
});

Deno.test("DB が失敗したら既定の環境へ倒さずエラーにする", async () => {
  await assertRejects(() =>
    billingEnvironmentOf(
      rpcClient({ data: null, error: { message: "boom" } }),
      "account-1",
      reader({ STRIPE_SECRET_KEY: LIVE }),
    )
  );
  await assertRejects(() =>
    billingEnvironmentOf(
      rpcClient({ data: "staging", error: null }),
      "account-1",
      reader({ STRIPE_SECRET_KEY: LIVE }),
    )
  );
});

// ---------------------------------------------------------------- Stripe の API キー

Deno.test("本番の環境は本番のキーだけを使う", () => {
  assertEquals(
    stripeApiKey("production", reader({ STRIPE_SECRET_KEY: LIVE })),
    LIVE,
  );
  // 既定のキーがテストのキーなら、本番の環境では使わない
  assertThrows(
    () => stripeApiKey("production", reader({ STRIPE_SECRET_KEY: TEST })),
    BillingConfigurationError,
  );
  // 既定のキーが無ければエラー（検証用キーを代わりに使わない）
  assertThrows(
    () =>
      stripeApiKey(
        "production",
        reader({
          BILLING_ENVIRONMENT: "production",
          STRIPE_VERIFICATION_SECRET_KEY: TEST,
        }),
      ),
    BillingConfigurationError,
  );
});

Deno.test("本番の配備では、sandbox は検証用キーだけを使う", () => {
  assertEquals(
    stripeApiKey(
      "sandbox",
      reader({ STRIPE_SECRET_KEY: LIVE, STRIPE_VERIFICATION_SECRET_KEY: TEST }),
    ),
    TEST,
  );
  assertEquals(
    stripeApiKey(
      "sandbox",
      reader({
        STRIPE_SECRET_KEY: LIVE_RK,
        STRIPE_VERIFICATION_SECRET_KEY: TEST_RK,
      }),
    ),
    TEST_RK,
  );
});

Deno.test("本番の配備で検証用キーが無ければ、sandbox は本番キーに落ちずエラー", () => {
  assertThrows(
    () => stripeApiKey("sandbox", reader({ STRIPE_SECRET_KEY: LIVE })),
    BillingConfigurationError,
  );
});

Deno.test("検証用キーが本番のキーなら使わない（テスト専用の入口に本番を通さない）", () => {
  for (const base of [LIVE, TEST]) {
    assertThrows(
      () =>
        stripeApiKey(
          "sandbox",
          reader({
            STRIPE_SECRET_KEY: base,
            STRIPE_VERIFICATION_SECRET_KEY: LIVE_RK,
          }),
        ),
      BillingConfigurationError,
    );
  }
});

Deno.test("既定がテストの配備（dev / stg）では、検証用キーが無くても既定のキーで sandbox を賄う", () => {
  assertEquals(
    stripeApiKey("sandbox", reader({ STRIPE_SECRET_KEY: TEST })),
    TEST,
  );
  assertEquals(
    stripeApiKey(
      "sandbox",
      reader({
        STRIPE_SECRET_KEY: TEST,
        STRIPE_VERIFICATION_SECRET_KEY: TEST_RK,
      }),
    ),
    TEST_RK,
  );
});

// ---------------------------------------------------------------- Webhook 署名鍵

Deno.test("署名鍵: 既定の鍵は既定の環境、検証用の鍵は sandbox", () => {
  assertEquals(
    webhookSecrets(reader({
      STRIPE_SECRET_KEY: LIVE,
      STRIPE_WEBHOOK_SECRET: WH_LIVE,
      STRIPE_VERIFICATION_WEBHOOK_SECRET: WH_TEST,
    })),
    [
      { environment: "production", secret: WH_LIVE },
      { environment: "sandbox", secret: WH_TEST },
    ],
  );
});

Deno.test("署名鍵: 検証用の鍵が無ければ既定の 1 本だけ（本番の鍵を sandbox に使い回さない）", () => {
  assertEquals(
    webhookSecrets(
      reader({ STRIPE_SECRET_KEY: LIVE, STRIPE_WEBHOOK_SECRET: WH_LIVE }),
    ),
    [{ environment: "production", secret: WH_LIVE }],
  );
});

Deno.test("署名鍵: 検証用の鍵が既定と同じ値なら 1 本として扱う（dev / stg で同じ鍵を入れた場合）", () => {
  assertEquals(
    webhookSecrets(reader({
      STRIPE_SECRET_KEY: TEST,
      STRIPE_WEBHOOK_SECRET: WH_TEST,
      STRIPE_VERIFICATION_WEBHOOK_SECRET: WH_TEST,
    })),
    [{ environment: "sandbox", secret: WH_TEST }],
  );
});

Deno.test("署名鍵: 既定の鍵が無ければエラー", () => {
  assertThrows(
    () => webhookSecrets(reader({ STRIPE_SECRET_KEY: LIVE })),
    BillingConfigurationError,
  );
});

// ---------------------------------------------------------------- Webhook の検証

const SECRETS: WebhookSecret[] = [
  { environment: "production", secret: WH_LIVE },
  { environment: "sandbox", secret: WH_TEST },
];

const signer = new Stripe(TEST);

async function signed(livemode: boolean, secret: string) {
  const payload = JSON.stringify({
    id: "evt_1",
    object: "event",
    type: "checkout.session.completed",
    livemode,
    data: { object: {} },
  });
  const header = await signer.webhooks.generateTestHeaderStringAsync({
    payload,
    secret,
  });
  return { payload, header };
}

Deno.test("Webhook: 本番の鍵で署名された本番のイベントは production", async () => {
  const { payload, header } = await signed(true, WH_LIVE);
  const { event, environment } = await verifyStripeWebhook(
    payload,
    header,
    SECRETS,
  );
  assertEquals(environment, "production");
  assertEquals(event.id, "evt_1");
});

Deno.test("Webhook: 検証用の鍵で署名されたテストのイベントは sandbox", async () => {
  const { payload, header } = await signed(false, WH_TEST);
  const { environment } = await verifyStripeWebhook(payload, header, SECRETS);
  assertEquals(environment, "sandbox");
});

Deno.test("Webhook: 通った鍵の環境と livemode が食い違うイベントは拒否する", async () => {
  const forgedLive = await signed(true, WH_TEST);
  await assertRejects(
    () => verifyStripeWebhook(forgedLive.payload, forgedLive.header, SECRETS),
    Error,
    "STRIPE_WEBHOOK_ENVIRONMENT_MISMATCH",
  );
  const forgedTest = await signed(false, WH_LIVE);
  await assertRejects(
    () => verifyStripeWebhook(forgedTest.payload, forgedTest.header, SECRETS),
    Error,
    "STRIPE_WEBHOOK_ENVIRONMENT_MISMATCH",
  );
});

Deno.test("Webhook: どの鍵でも通らない署名・改ざんされた本文は拒否する", async () => {
  const unknown = await signed(false, "whsec_unknown");
  await assertRejects(
    () => verifyStripeWebhook(unknown.payload, unknown.header, SECRETS),
    Error,
    "STRIPE_WEBHOOK_SIGNATURE_INVALID",
  );
  const { payload, header } = await signed(false, WH_TEST);
  await assertRejects(
    () =>
      verifyStripeWebhook(payload.replace("evt_1", "evt_2"), header, SECRETS),
    Error,
    "STRIPE_WEBHOOK_SIGNATURE_INVALID",
  );
});

Deno.test("Webhook: 検証用の鍵が無い配備は、テストのイベントを署名で拒否する", async () => {
  const { payload, header } = await signed(false, WH_TEST);
  await assertRejects(
    () =>
      verifyStripeWebhook(payload, header, [
        { environment: "production", secret: WH_LIVE },
      ]),
    Error,
    "STRIPE_WEBHOOK_SIGNATURE_INVALID",
  );
});

// ---------------------------------------------------------------- Checkout Session

Deno.test("Checkout Session の環境は ID の接頭辞で決まる（推測しない）", () => {
  assertEquals(checkoutSessionEnvironment("cs_live_a1B2"), "production");
  assertEquals(checkoutSessionEnvironment("cs_test_a1B2"), "sandbox");
  assertEquals(checkoutSessionEnvironment("cs_a1B2"), null);
  assertEquals(checkoutSessionEnvironment("cs_test_"), null);
  assertEquals(checkoutSessionEnvironment("x cs_test_a1"), null);
});

// ---------------------------------------------------------------- ストア課金

Deno.test("ストア課金のイベントの環境: RevenueCat（大文字）と Adapty（先頭大文字）の表記だけを受ける", () => {
  assertEquals(storeEventEnvironment("SANDBOX"), "sandbox");
  assertEquals(storeEventEnvironment("PRODUCTION"), "production");
  assertEquals(storeEventEnvironment("Sandbox"), "sandbox");
  assertEquals(storeEventEnvironment("Production"), "production");
});

Deno.test("ストア課金のイベントの環境: 知らない値は null（どちらかに倒さない）", () => {
  for (const value of ["sandbox", "prod", "", undefined, null, 1, {}]) {
    assertEquals(storeEventEnvironment(value), null);
  }
});
