---
name: cloudflare-domain
description: "Cloudflare Registrar API で独自ドメインを検索・購入し、Worker のカスタムドメインに紐づけて HTTPS 疎通まで通す手順。「独自ドメインを取って」「年間◯円以下のドメイン」「ドメインを買ってデプロイして」「ドメインの空き確認」「カスタムドメインを Worker に付けたい」「.fyi / .cc / .link」「公開URLを決めたい」と言われたら、cloudflare-stack と合わせて最初に起動すること。購入は課金・返金不可なので、承認ゲートを必ず通す。"
---

# Cloudflare 独自ドメインの取得とデプロイ

目的: **サービス名 → 安いドメインの候補 → 購入承認 → 購入 → Worker に紐づけ → HTTPS 確認**を、
Cloudflare 内（Registrar API + `cf` CLI）だけで完結させる。出典は公式
[Registrar API](https://developers.cloudflare.com/registrar/registrar-api/index.md) と
[cf の cloudflare.config.ts](https://developers.cloudflare.com/cf/projects/cloudflare-config/index.md)
（`domains` フィールド）。**Registrar API は beta**。仕様が変わりうるので、迷ったら上記を読み直す。

## 0. 最初に確認すること

1. `PROJECT.md` の `platform` に `cloudflare` を含むか（含まなければ対象外。Vercel のドメインは `vercel-deploy`）。
2. **どの Worker にどのホスト名を付けるか**（apex / `api.` / `app.` 等）。`PROJECT.md` に無ければユーザーに確認する。
3. **サービスの特性**（対象ユーザー・B2C/開発者向け/内部ツール・メールを送るか）と**予算上限**（例: 年 1,500 円以下）、TLD の希望。**更新料基準で判断する**（初年度だけ安い TLD がある）。
4. 前提（ユーザーが一度だけ行う。エージェントは代行しない）:
   - Cloudflare に支払い方法・既定の登録者連絡先を設定し、Domain Registration Agreement に同意済み
   - API トークンに **Registrar の書き込み権限**がある（`CLOUDFLARE_API_TOKEN`。Doppler → `env-naming.md`）
   - `CLOUDFLARE_ACCOUNT_ID`（非機密の識別子。GitHub variable。`env-naming.md` §3.1）

   足りなければ**作業を止めて不足を伝える**。トークンの値はチャットに出さない。

## 1. 候補を作る（サービス特性 × 更新料で提案する）

サービス名から 10〜20 個のドメイン案を作る（短さ・綴りやすさ・既存商標に当たらないこと）。
**TLD は「サービスの特性に合うもの」のうち更新料が安いものを選び、理由つきで提案する。**
最安だけ・`.com` だけを機械的に出さない。特性が `PROJECT.md`（プロダクト概要・主なユーザー）に
無ければ、ユーザーに 1 度だけ確認する。

### 1.1 特性 → TLD の選び方

| サービスの特性 | 優先する TLD | 理由 |
|---|---|---|
| 一般消費者向け（B2C）・決済や個人情報を扱う・信頼が売上に直結 | `.com`（更新 $11.17） | 認知と信頼が最も高く、手入力・口頭でも間違えにくい。**ここは安さより信頼を優先**し、`.com` が取れなければ `.app` |
| 開発者向けツール・API・SaaS・技術系 | `.dev` / `.app`（$12.20 / $14.20） | 技術系に馴染む。両方とも HTTPS 必須（HSTS preload）で、Workers 常時 HTTPS と相性が良い |
| モバイルアプリのバックエンド・公開 URL を人に見せない | `.fyi` / `.link` / `.cc`（$5.20 / $7.20 / $8.00） | 人が打たない・信頼を問われないので、**最安で十分** |
| 実験・検証・社内ツール・大量に立ち上げる小規模サービス | `.fyi`（$5.20）→ `.link` → `.cc` | 失っても痛くない。更新料を最小にする |
| 情報・ニュース・ドキュメント系 | `.fyi` / `.link` | 内容に合い、安い |
| ブランドを作りたい（英単語と組み合わせる） | `.ing`（$10.20）/ `.cc` | 名前の自由度が高い |

### 1.2 避けるもの

- **`.bid` / `.trade` / `.win`**（$5.18 で最安だが）: スパム用途の印象が強く、**メールを送るサービス
  （認証メール・通知）では到達性に響く傾向がある**。既定では提案しない（提案するなら理由を添える）。
- **`.uk` などの国別 TLD**: 対象国外のサービスには不適。
- **初年度だけ安い TLD**（`.dev` $8.20 → $12.20、`.app` $8.20 → $14.20）: 更新料で比較する。

### 1.3 提案の出し方

**特性に合う案を 2〜3 個**、次の形で出す（購入承認 §3 の前段）。

```
A（推奨・特性適合）: myservice.dev  更新 $12.20/年  … 開発者向けなので .dev。HTTPS 必須で相性が良い
B（最安）          : myservice.fyi  更新 $5.20/年   … 年 $7 安い。技術系の印象は弱い
C（信頼優先）      : myservice.com  更新 $11.17/年  … 将来 B2C に広げるなら
```

価格は下表が**目安**（2026-12-15 の公式一覧）で、**判断は §2 の Check API が返す実価格で行う。**

| TLD | 更新料/年 | | TLD | 更新料/年 |
|---|---|---|---|---|
| `.fyi` | $5.20 | | `.com` | $11.17 |
| `.link` | $7.20 | | `.dev` | $12.20 |
| `.cc` | $8.00 | | `.app` | $14.20 |
| `.ing` | $10.20 | | `.xyz` | $13.50 |

## 2. 空き状況と実価格を確認する（購入前は必ず Check）

```bash
BASE="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/registrar"

# 発見用（キャッシュ。購入判断に使わない）
curl -s "$BASE/domain-search?q=<keyword>&limit=10" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN"

# 確定用（レジストリに直接問い合わせる。1 回 20 件まで）
curl -s -X POST "$BASE/domain-check" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"domains":["myservice.fyi","myservice.cc","myservice.link"]}'
```

- `registrable: false` の `reason`: `domain_unavailable` / `extension_not_supported_via_api` /
  `extension_not_supported` / `extension_disallows_registration`。
  **`.fyi` / `.cc` 等が API 購入に対応しているかは Check の結果でのみ確定する**（事前に決めつけない）。
  `extension_not_supported_via_api` ならダッシュボードで購入するようユーザーに案内する。
- `pricing.renewal_cost` が予算を超える候補は落とす。JPY 換算は参考値として添える（レートは明記する）。

## 3. 購入承認（MANDATORY・省略不可）

**購入は課金され、成功後は返金不可。** 次を提示して、**ユーザーの明示的な承認を得てから**購入する。
「ドメインを取ってデプロイして」という指示は、**特定のドメイン・価格への承認ではない**。

```
ドメイン: myservice.cc / 初年度 $8.00 / 更新 $8.00/年（約 1,240 円）
課金先: Cloudflare アカウントの既定の支払い方法（返金不可）
自動更新: API 経由は既定で OFF → 購入後にダッシュボードで ON にする必要あり
```

承認が得られた候補だけを購入する。複数買う・予算を超える・承認と違うドメインを買うのは禁止。

## 4. 購入する

```bash
curl -s -X POST "$BASE/registrations" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"domain_name":"myservice.cc"}'
```

- `201` = 完了、`202` = 処理中。**どちらも正常**。`202` で**同じ購入を再送しない**
  （二重課金の恐れ）。`GET $BASE/registrations/<domain>/registration-status` を `state` が
  `succeeded` / `failed` / `action_required` / `blocked` になるまで見る。
  `action_required` はポーリングを止めてユーザーに必要な操作を伝える。
- 既定は `auto_renew: false`・`privacy_mode: redaction`（対応 TLD のみ）。**更新と移管の API は未提供**。
  **有効期限切れでドメインを失わないよう、購入後に自動更新をダッシュボードで ON にするよう必ず伝える**
  （期限は `expires_at`）。
- ゾーンが `active` になるまで少し待つ（次の手順で `cf deploy` が落ちたら、ゾーンの状態を確認してから再実行）。

## 5. Worker に紐づける（`cf` CLI。Wrangler の `routes` は使わない）

`cloudflare/workers/<name>/cloudflare.config.ts` の `worker.domains` に書く
（`cloudflare.md` §2: `wrangler.*` を作らない）。

```ts
export default defineConfig(({ mode }) => ({
  worker: {
    name: resourceName('starter', mode),
    // ...
    // custom domain は production だけ。staging / dev は workers.dev のまま
    domains: mode === 'production' ? ['myservice.cc', 'api.myservice.cc'] : [],
  },
}))
```

- 有効なゾーン上のホスト名なら、DNS レコードと証明書は**自動で作られる**。
  **同じホスト名に既存の CNAME があると作れない**（先に消す）。
- カスタムドメインを付けると `workersDev` は既定で `false` になる。
- ドメイン名はハードコードせず、**公開値として `PROJECT.md` か環境変数に 1 か所**で持つ
  （Web 側の `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` の URL と一致させる）。
- Supabase 親 × Cloudflare 子なら、**Supabase の Auth redirect URL / CORS の許可オリジン**も新ドメインに更新する
  （更新しないと、ログインや API 呼び出しが本番だけ失敗する）。

## 6. デプロイと疎通確認

```bash
deploy-cloudflare <name> --mode production --dry-run   # ローカルはここまで。実デプロイは CI（deploy-cloudflare.yml）
```

CI のデプロイ後に確認する（**「デプロイが成功した」で終わらせない**）:

```bash
curl -sI https://myservice.cc | head -5     # 200 系 + TLS（証明書発行直後は数分かかることがある）
dig +short myservice.cc
```

## 7. 報告に含めること

購入したドメインと実額、有効期限、**自動更新が OFF であること（ON にする依頼）**、紐づけた Worker と
ホスト名、疎通結果（実行したコマンドと結果）。確認していないことは「未確認」と書く。

## 禁止

- 承認前の購入／承認と異なるドメインの購入／`202` の再送
- Check を飛ばし、Search やこの Skill の価格表だけで購入を決める
- `CLOUDFLARE_API_TOKEN` をチャット・ログ・コミットに出す（`mcp-doppler.md`）
- Wrangler 設定ファイル（`wrangler.jsonc` の `routes`）の作成
- 予算内かの判断を初年度価格だけで行う（更新料で見る）
