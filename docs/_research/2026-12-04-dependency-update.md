# 依存の一括更新（2026-12-04）

ユーザー指示: 「内部一通りアップデート」。メジャーも含めて上げる（ユーザー選択）。

## 上げたもの

| 対象 | 変更 | 備考 |
|---|---|---|
| nixpkgs / git-hooks（`devenv.lock`） | 2026-10 → 2026-12-03 | Python 3.14.10 / Deno 2.9.8 / uv 0.13.10 / prek 0.5.11 |
| Node（`devenv.nix` の公式バイナリ） | 24.22.1 → **26.14.0** | Node 26 は 2026-10-28 から Active LTS。Vercel の既定も 26。`engines` / `eas.json` / `@types/node` を 26 に統一（以前は root と cloudflare だけ 24 で食い違っていた） |
| Bun | 1.4.4 → 1.4.5 | セキュリティリリース（lsquic / c-ares / SQLite / llhttp / BoringSSL） |
| Terraform | 1.16.5 → 1.17.3 | Go 1.26.10 ビルド（CVE-2026-111943） |
| **Supabase CLI** | nixpkgs 2.111.0 → **公式バイナリ 3.5.0** | nixpkgs に 3.x が無いので terraform と同じく公式 tarball を pin。破壊的変更は下記 |
| Storybook | 10.6.7 → **11.0.2** | docgen がサーバー側に移り既定で有効。`typescript.reactDocgen` は no-op（12 で削除）なので削除 |
| postgres.js | 3.4.9 → **4.2.0**（drizzle / Edge Functions） | 下記 |
| ty | 0.0.98 → **1.1.0** | ルール名の変更に追従（下記） |
| posthog-react-native | 4.x → **5.0.1** | コード変更なし。ダッシュボードのイベント名が変わる（下記） |
| NativeWind / react-native-css | 5.0.0-rc.0 / 3.1.0-rc.0 → 5.0.0-rc.2 / 4.0.0-rc.1 | NativeWind rc.2 が react-native-css 4 を peer に要求 |
| tsrs | 0.24.0-ts7.1.0-beta → 7.1.0-beta.tsrs9 | 版の付け方が TypeScript 準拠に変わっただけ（後退ではない） |
| Tauri crates（`Cargo.lock`） | tauri 2.13.0 ほか | webkit2gtk crate 3.x も system-deps は `webkit2gtk-4.1` のまま（devenv の Linux 依存は変更不要） |
| その他 JS / Python | 範囲内で最新 | fastapi 0.165.1 / uvicorn 0.55 / next 16.5.0 / expo 58.1.1 ほか |
| セキュリティ override | `cross-spawn` 7.1.2 を追加、node-forge 1.4.4、minimatch 11.0.10。`glob` は依存から消えたので override と検証を削除（ユーザー承認・PROJECT.md に記録） | `bun audit` は 0 件（更新前 12 件） |

## 上げなかったもの（理由付き）

| 対象 | 留めた版 | 理由 |
|---|---|---|
| **TypeScript** | 6.0.3 | 7.0 は従来の JS API（`ts.createProgram` 等）を持たない。`@hey-api/openapi-ts` と Storybook のサーバー docgen が JS API を使う。型検査は tsrs なので 7 にしても検査は速くならない。**7.1 の新 API が出たら再検討** |
| Expo が固定するネイティブモジュール | async-storage 2.2.0 / reanimated 4.7.1 / worklets 0.13.0 / gesture-handler ~3.3.0 / react-native-svg 15.16.0 / react 19.3.0（mobile） | Expo SDK 58.1.1 の `bundledNativeModules.json` の指定。npm の最新（async-storage 3 など）は SDK 58 が未対応。`expo install --check` で一致を確認済み |
| httpx | 0.28.1 | supabase-py 2.34.1（最新）が `httpx<0.29` で上限を付けている |
| lightningcss（override） | 1.30.1 | react-native-css 4.0.0-rc.1 も peer は `>=1.27` だが実際は 1.30 系で作られており、1.33.0 では `expo export` が `failed to deserialize; expected an object-like struct named Specifier` で落ちる（iOS / Android とも 1.30.1 で通ることを確認） |
| js-yaml の override | 4 系 | 推移的依存の互換範囲を保つための override。メジャーを強制すると依存元が壊れる |

## 破壊的変更への対応

### Supabase CLI v3（https://supabase.com/docs/guides/local-development/cli/migrating-to-v3）

- 既定の対象がローカルになった: `--local` を削除（`gen types` / `seed buckets` / `test db`）
- リモート指定は `--remote` / `--remote=<ref>`（`--linked` / `--project-ref` の置き換え。`link --project-ref` は従来どおり）
- ホストを変更するコマンドは非対話で `--yes` 必須: `scripts/supabase/deploy-{config,functions,buckets}.sh` と `seed:storage`（remote）に付与
- 優先順位の変更（`SUPABASE_*` env が `[remotes.*]` に勝つ）と `[inbucket]` → `[local_smtp]` は `supabase-config` Skill に記載。`mode: boilerplate` の間は `config.toml` が無いので影響なし

### postgres.js v4

- `infer: false` が既定になり、`Date` / boolean / 配列のパラメータ型をサーバーが決める。スキーマは `timestamptz` のみで、`sql.array()` / `.begin()` も使っていないので影響なし
- Deno 版の配布が無くなった（deno.land/x は 3.4.9 まで）。Edge Functions は `npm:postgres@^4.2.0`。**4.2.0 未満は Deno 2.1 の TLS で `PROTOCOL_ERROR` / ハングする**（#1346）ので下げない
- drizzle-orm 0.45.x の peer は `postgres >=3`

### ty 1.x

- `unsound-return-statement` → `unsound-return`（`backend-py/pyproject.toml`）
- 診断名の変更: `invalid-return-type` → `invalid-explicit-return`、`unresolved-attribute`（Optional）→ `missing-union-attribute`、`invalid-method-override` → `incompatible-method-override`。`scripts/toolchain/ty.test.py` の期待値を更新（どれも引き続きエラーで落ちることは変わらない）

### posthog-react-native 5

- バックグラウンド復帰が `Application Became Active` ではなく `Application Opened`（`from_background: true`）になる。**既存のダッシュボード・インサイトは要更新**
- 送信先が `/i/v1/analytics/events` に変わる。Web の `/ingest/:path*` リライトは汎用なのでそのまま通る

### TypeScript 6 の `types` 既定値

- TS 6 から `types` の既定が `[]`。mobile と native-ui は、依存の型定義が `/// <reference types="node" />` を持ち込んでいたので動いていた（react-native-css 3 / expo 58.0）。更新で参照が消え `node:fs` が解決できなくなったため、web / desktop と同じく `types: ["node"]` と `@types/node` を明示した
- `@testing-library/jest-dom` は Storybook 10 経由で入っていた（未宣言の利用）。root の devDependencies に明示した

### その他

- `store-listing` profile: nixpkgs の `chromium` は Linux 専用で、macOS では profile ごと評価が失敗していた。Linux だけで入れ、macOS は `PLAYWRIGHT_CHROMIUM_PATH` に手元の Chrome を渡す
- 検証: `ci-check` / `build-frontend` / `build-storybook` + `storybook-smoke`（171 ストーリー描画・Storybook 11 の props 表も表示）/ `mobile-export`（iOS・Android）

## 出典

- Storybook 11: https://storybook.js.org/docs/releases/migration-guide
- TypeScript 7.0: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/
- Node release schedule: https://github.com/nodejs/Release
- postgres.js v4: https://github.com/porsager/postgres/releases/tag/v4.0.0
- ty changelog: https://github.com/astral-sh/ty/blob/main/CHANGELOG.md
- posthog-react-native: https://github.com/PostHog/posthog-js/blob/main/packages/react-native/CHANGELOG.md
- Expo SDK 58 bundled modules: https://cdn.jsdelivr.net/npm/expo@58.1.1/bundledNativeModules.json
