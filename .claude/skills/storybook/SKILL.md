---
name: storybook
description: Storybook（Web の shadcn/ui と Mobile の gluestack-ui + NativeWind v5 を 1 つのカタログで扱う）のガイダンス。Story ファイルの作成、FSD 構成に合わせたサイドバー構造、デバイス枠プリセット、Next.js / expo-router のモック、HMR 設定に使用。**`frontend/.storybook/` を触るとき、および「Mobile コンポーネントにスタイルが当たらない」「bg-primary だけ効かない」「ビルドは通るのにブラウザで全ストーリーが落ちる」「テーマ切替が効かない」「@/ の import が別アプリに解決される」といった症状のときは必ず起動すること**（症状別の原因と対処を「ハマりどころ早見表」にまとめてある）。ストア掲載用スクショを Storybook から撮る場合の注意も扱う。
---

# Storybook スキル

このプロジェクトは **Storybook 11 + Vite** をローカルプロセスで実行し、packages と apps の UI コンポーネントを一元管理しています。

## 構成

| 項目           | 場所                                |
| -------------- | ----------------------------------- |
| Storybook 設定 | `frontend/.storybook/main.ts`       |
| Preview / デコレータ | `frontend/.storybook/preview.tsx` |
| CSS            | `frontend/.storybook/storybook.css` |
| Framework      | `@storybook/react-native-web-vite`（Vite） |

**Web（shadcn/ui）と Mobile（gluestack-ui + NativeWind v5）を 1 つのカタログで扱う。**
Mobile のスタイルも適用される（仕組みと注意点は末尾の
「NativeWind v5 (Mobile) を Storybook で動かす」を必読）。

---

## ⚠️ ハマりどころ早見表（`.storybook/` を触る前に必ず読む）

過去に**実際に踏んだ**もの。症状が特徴的なので、症状から原因を引ける形にしてある。
それぞれの詳細は各セクションへ。

| 症状 | 原因 | 対処 |
|---|---|---|
| Mobile が**全部**無スタイル | `react-native-css/babel` の import 書き換えが未適用。RNW が className を捨てる | `main.ts` の `pluginReactOptions.babel.presets` |
| `rounded-md`/`h-9` は効くのに **`bg-primary`/`flex-row` だけ**効かない | RNW が `<head>` 先頭に**レイヤー無し**で CSS を挿す。レイヤー無しは全 `@layer` に勝つ | `storybook.css` でユーティリティを**レイヤー無し**かつ `globals.css` より**前**に import |
| `storybook build` は成功するのに**ブラウザで全ストーリーが落ちる**（`Cannot access 'X' before initialization`） | `react-native-web` 内部まで import 書き換えされ循環参照 → Rollup が自己参照に畳む | `main.ts` の `exclude` で `react-native-web` を Babel 対象外に |
| mobile の import が**なぜか web の実装に解決される**（エラーは出ない） | `@/` が web/mobile で別物を指すのに Vite の alias はグローバル | `main.ts` の `fsdAliasPlugin`（importer で振り分け） |
| `require('@/assets/...')` だけ壊れる | mobile の `@/` は **2 段構え**（FSD は `src/`、それ以外はアプリ直下） | 同上（`mobileBaseFor`） |
| `ReferenceError: require is not defined` | `expo-router` 内部の CJS | `.storybook/mocks/expo-router.tsx`（完全一致 alias） |
| **ストーリーが空になる**（`#storybook-root` が空 div。ビルドも型も lint も通る） | `SafeAreaView` / `useSafeAreaInsets` を含む mobile ストーリーが `SafeAreaProvider` の外で描かれている（コンソールに `No safe area value available`） | `preview.tsx` の mobile デコレータの対象に**そのストーリーの `title` が入っているか**を確認する（現在は `Packages/UI Mobile*` と `Apps/Mobile*`）。新しい title 接頭辞を作ったら足す |
| **URL でテーマを指定しても切り替わらない** | **story 側の `globals` が URL の globals を上書きする** | story に `globals` を書かない（下記） |
| **dark を指定したのに light のまま撮れる** | reanimated の CSS アニメーションを含む story で addon-themes の effect が走らない | 撮影側で強制適用 + 検証（下記） |

### story に `globals` を書かない

```ts
// ❌ これを書くと URL の ?globals=theme:dark が**無視される**
const meta = { globals: { viewport: { value: 'iphone-6-9' } } }
```

story-level の `globals` は URL globals を上書きする。画面幅の切り替えは**ツールバーの
Viewport ツール**で行う（`MobileView` / `TabletView` 用の Story も作らない。後述の規約どおり）。
撮影スクリプト（`screenshots-storybook`）はテーマを URL globals で渡すので、
ここを守らないと**無言で違うテーマの画像が出来上がる**。

### reanimated の CSS アニメーションはテーマ切替を壊す

`HelloWave` のように reanimated の CSS アニメーション（`animationName` 等）を使う story では、
`@storybook/addon-themes` の `withThemeByClassName` の effect が実行されず、
**`<html>` に `.dark` が付かない**。それを含む上位 story（`HomeScreen`）も道連れになる。

- **Storybook を目視で見るとき**: その画面はテーマ切替が効かない（既知の制限）
- **撮影するとき**: `screenshots-storybook` が `<html>` のクラスを強制適用し、
  適用できたかを検証して `theme-decorator` 警告を出す（画像自体は正しくなる）

### 検証は「ビルドが通った」で終わらせない

**`build-storybook` の成功は動作保証にならない。** 上表のとおり、
「ビルドは成功するがブラウザで全ストーリーが落ちる」「クラスは出ているが CSS が当たっていない」
という壊れ方が実際に起きている。`.storybook/` を変更したら**必ずブラウザで実測**する:

```js
// 例: computed style を実測する（headless Chromium + playwright-core）
const cs = getComputedStyle(el)
// bg-primary が効いていれば backgroundColor は transparent 以外になる
```

**機械的に確かめる手段は 2 つある。**

```bash
build-storybook
devenv shell -P store-listing -- storybook-smoke    # 全ストーリーを開いて空描画 / ページエラーを検知
devenv shell -P store-listing -- storybook-smoke --filter "Apps/Mobile"
devenv shell -P store-listing -- storybook-smoke --url http://localhost:6006   # 起動中の Storybook を見る
```

| 手段 | 見るもの | いつ |
|---|---|---|
| **`storybook-smoke`** | **ストーリーが 1 要素でも描けたか / ページエラーが出ていないか**。全ストーリーが対象で、CI（`storybook-smoke` job）でも回る | `.storybook/` を触ったとき / ストーリーを追加したとき |
| `screenshots-storybook` | 撮影のついでに描画の有無・画像の読み込み・テーマ適用を検査 | 掲載画像を作るとき・回帰確認 |

`storybook-smoke` が見ているのは**「描けたか」だけ**。上表の壊れ方はどれも
「1 つも描画されない」形で出るため、そこに絞れば誤検知が無く、オフにされずに残る。
見た目・配色・レイアウトは対象外（人が見る / 撮って比べる領域）。

実装は `scripts/storybook/smoke.mjs`。storybook-static の配信と Chromium の探索は
`scripts/storybook/harness.mjs` に切り出してあり、`screenshots-storybook` と共通。
**Chromium は `-P store-listing`（`pkgs.chromium`）が供給する**
（`PLAYWRIGHT_CHROMIUM_PATH` で明示することもできる）。

## 起動方法

Storybook は `frontend` で Next.js と同時にバックグラウンドで起動します。

```bash
# 軽量セット (Supabase + backend + storybook) を起動 → TUI 内で Storybook ログ閲覧・再起動可能
devenv up

# Storybook + Next.js (web) を同時起動
dev-web
```

ブラウザで `http://localhost:6006` にアクセス。

## Story ファイルの配置

### 対象ディレクトリ

`main.ts` の `stories` は **`{ directory, files, titlePrefix }` 形式**で登録している。
`titlePrefix` がサイドバーの階層を決めるので、**各ストーリーで `title` を書く必要はない**
（書くと `titlePrefix` と二重になる）。

```typescript
// frontend/.storybook/main.ts（抜粋）
stories: [
  // Web UI
  { directory: '../packages/ui/src/components', files: '*.stories.@(ts|tsx)',
    titlePrefix: 'Packages/UI Web/Components' },
  { directory: '../packages/ui/src/magicui', files: '**/*.stories.@(ts|tsx)',
    titlePrefix: 'Packages/UI Web/MagicUI' },
  // Mobile UI（gluestack-ui + NativeWind v5）
  { directory: '../packages/native-ui/components', files: '**/*.stories.@(ts|tsx)',
    titlePrefix: 'Packages/UI Mobile/Components' },
  // apps/web の FSD レイヤー
  { directory: '../apps/web/src/widgets',  files: '**/ui/**/*.stories.@(ts|tsx)', titlePrefix: 'Widgets' },
  { directory: '../apps/web/src/entities', files: '**/ui/**/*.stories.@(ts|tsx)', titlePrefix: 'Entities' },
  { directory: '../apps/web/src/features', files: '**/ui/**/*.stories.@(ts|tsx)', titlePrefix: 'Features' },
]
```

新しい置き場所を増やしたいときは、**glob を足すのではなくエントリを 1 つ追加**する。

### サイドバー構造（FSD 準拠）

**MANDATORY**: Story の `title` はプロジェクトのモノレポ・FSD 構成に合わせる。

| 対象               | title パターン                          | 例                                   |
| ------------------ | --------------------------------------- | ------------------------------------ |
| packages/ui    | `packages/ui/{Component}`           | `packages/ui/Button`             |
| packages/native-ui | `packages/native-ui/{Component}`        | `packages/native-ui/Button`          |
| apps/web entities  | `apps/web/entities/{slice}/{Component}` | `apps/web/entities/quest/QuestCard`  |
| apps/web features  | `apps/web/features/{slice}/{Component}` | `apps/web/features/vote/VoteModal`   |
| apps/web widgets   | `apps/web/widgets/{slice}/{Component}`  | `apps/web/widgets/app-shell/Sidebar` |

```typescript
// ✅ Good: FSD 構造に準拠
const meta = {
  title: "apps/web/entities/quest/QuestCard",
  component: QuestCard,
} satisfies Meta<typeof QuestCard>;

// ❌ Bad: 独自のカテゴリ名
const meta = {
  title: "Entities/Quest/QuestCard",
  component: QuestCard,
};

// ❌ Bad: フラットな構造
const meta = {
  title: "QuestCard",
  component: QuestCard,
};
```

## Story ファイルの書き方

### 基本テンプレート

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "storybook/test";
import { ComponentName } from "./component-name";

const meta = {
  title: "apps/web/entities/slice/ComponentName",
  component: ComponentName,
  parameters: {
    layout: "centered", // or 'fullscreen', 'padded'
  },
  tags: ["autodocs"],
  args: {
    // イベントハンドラーはデフォルト値として fn() を設定
    onClick: fn(),
  },
  argTypes: {
    // Props のコントロール設定
    category: {
      control: "select",
      options: ["option1", "option2"],
    },
  },
} satisfies Meta<typeof ComponentName>;

export default meta;
type Story = StoryObj<typeof meta>;

// 基本ストーリー
export const Default: Story = {
  args: {
    title: "Default Title",
    // ...other props
  },
};

// バリエーション
export const WithCustomProps: Story = {
  args: {
    title: "Custom Title",
    variant: "secondary",
  },
};

// カスタムレンダリング
export const CustomRender: Story = {
  render: () => (
    <div className="flex gap-4">
      <ComponentName title="Item 1" />
      <ComponentName title="Item 2" />
    </div>
  ),
};
```

### Decorator の使用

```typescript
const meta = {
  // ...
  decorators: [
    (Story) => (
      <div className="w-[400px]">
        <Story />
      </div>
    ),
  ],
};
```

## Storybook 11 のお作法（MANDATORY）

### インポートパターン

**CRITICAL**: Storybook 11 では `storybook/*` からインポートする。`@storybook/*` は非推奨。

| 用途                 | Storybook 11          | 旧（非推奨）              |
| -------------------- | --------------------- | ------------------------- |
| テストユーティリティ | `storybook/test`      | `@storybook/test`         |
| React ユーティリティ | `storybook/react`     | `@storybook/react`（一部）|
| プレビュー API       | `storybook/preview-api` | `@storybook/preview-api` |

### 必須インポート

```typescript
// テスト・アクション用（MANDATORY）
import { fn, expect, userEvent, within } from "storybook/test";

// 型定義（これは @storybook/react のまま）
import type { Meta, StoryObj } from "@storybook/react";

// Portable Stories（コンポーネントテスト連携用）
import { composeStories } from "storybook/react";
```

### アクションの定義

**MANDATORY**: イベントハンドラーには必ず `fn()` を使用する。

```typescript
// ✅ GOOD: fn() を使用
import { fn } from "storybook/test";

const meta = {
  component: Button,
  args: {
    onClick: fn(),
    onHover: fn(),
  },
} satisfies Meta<typeof Button>;

// ❌ BAD: action() を使用（Storybook 8 以前の書き方）
import { action } from "@storybook/addon-actions";

const meta = {
  component: Button,
  argTypes: {
    onClick: { action: "clicked" },  // 使用禁止
  },
};
```

### Play Function（インタラクションテスト）

```typescript
import { fn, expect, userEvent, within } from "storybook/test";

export const ClickTest: Story = {
  args: {
    onClick: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button");

    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalled();
  },
};
```

### Portable Stories（コンポーネントテスト連携）

Story を Vitest/Jest のテストで再利用する場合：

```typescript
// component.stories.tsx
export const Default: Story = { args: { title: "Hello" } };
export const Loading: Story = { args: { isLoading: true } };

// component.test.tsx（Vitest/Jest）
import { composeStories } from "storybook/react";
import { render, screen } from "@testing-library/react";
import * as stories from "./component.stories";

const { Default, Loading } = composeStories(stories);

test("renders default state", () => {
  render(<Default />);
  expect(screen.getByText("Hello")).toBeInTheDocument();
});

test("renders loading state", () => {
  render(<Loading />);
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
});
```

## Next.js モック

### 設定済みモック

| モジュール        | モックファイル                        |
| ----------------- | ------------------------------------- |
| `next/navigation` | `.storybook/mocks/next-navigation.ts` |
| `next/link`       | `.storybook/mocks/next-link.tsx`      |
| `next/image`      | `.storybook/mocks/next-image.tsx`     |

### エイリアス設定

**まず「そもそも alias が要るか」を確認すること。**

| 対象 | alias | 理由 |
|---|---|---|
| `@workspace/*`（ui / native-ui / tokens / query …） | **不要** | Vite が各パッケージの `package.json` の `exports` をそのまま解決する |
| `react-native` → `react-native-web` | **不要** | framework（`@storybook/react-native-web-vite`）が設定済み |
| `@/`（apps/web の FSD） | **必要** | ルートの tsconfig が solution-style（`files: []` + `references`）で paths を持たないため |
| `next/*` / `next-intl` | **必要になったときだけ** | 現状どのストーリーも参照していないので mock は置いていない |

> ⚠️ Webpack builder 時代は `@workspace/ui/components` のような **subpath alias を手で
> ミラーする**必要があったが、Vite 移行で不要になった。**復活させないこと**（`exports` と
> 二重管理になり、片方だけ更新されて壊れる）。

Next.js のモックを足す場合は **配列形式**で定義し、**より具体的なパスを先に**書く
（オブジェクト形式は解決順序が保証されない）。

```typescript
// frontend/.storybook/main.ts viteFinal
resolve: {
  alias: [
    // App aliases - 具体的なパスを先に
    { find: '@/shared/lib/i18n', replacement: join(__dirname, './mocks/shared-lib-i18n.tsx') },
    { find: '@', replacement: join(__dirname, '../apps/web/src') },
    // next-intl - 具体的なサブパスを先に
    { find: 'next-intl/navigation', replacement: join(__dirname, './mocks/next-intl.tsx') },
    { find: 'next-intl/routing', replacement: join(__dirname, './mocks/next-intl.tsx') },
    { find: 'next-intl/server', replacement: join(__dirname, './mocks/next-intl.tsx') },
    { find: 'next-intl', replacement: join(__dirname, './mocks/next-intl.tsx') },
  ],
}
```

→ 詳細は「トラブルシューティング > Vite エイリアスの順序問題」を参照

### モックの実装例

**next-navigation.ts**:

```typescript
export const usePathname = () => "/";
export const useRouter = () => ({
  push: () => {},
  replace: () => {},
  back: () => {},
});
export const useSearchParams = () => new URLSearchParams();
```

**next-image.tsx**:

```typescript
import type { CSSProperties } from "react";
import * as React from "react"; // JSX 用に必須

interface MockImageProps {
  src: string | { src: string };
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
}

function NextImage({
  src,
  alt,
  fill,
  className,
  style,
  ...props
}: MockImageProps) {
  const imgSrc = typeof src === "string" ? src : src.src;

  if (fill) {
    return (
      <img
        src={imgSrc}
        alt={alt}
        className={className}
        style={{
          position: "absolute",
          height: "100%",
          width: "100%",
          inset: 0,
          objectFit: "cover",
          ...style,
        }}
        {...props}
      />
    );
  }

  return (
    <img
      src={imgSrc}
      alt={alt}
      className={className}
      style={style}
      {...props}
    />
  );
}

export default NextImage;
```

## アイコン

**MANDATORY**: Lucide React を使用する。Material Symbols は使用しない。

```typescript
// ✅ Good: Lucide React
import { Trophy, Flag, TrendingUp } from "lucide-react";

// ❌ Bad: Material Symbols / Google Fonts
<span className="material-symbols-outlined">sports</span>;
```

アイコンマッピングは `packages/ui/components/icon/icon.tsx` で管理。

## HMR（Hot Module Replacement）

### 有効化の条件

1. `CI=true` 環境変数を設定しない
2. `storybook:ci` ではなく `storybook` スクリプトを使用

### 確認方法

ファイルを編集して自動リロードされることを確認。

## NativeWind v5 (Mobile) を Storybook で動かす（解決済み・触るときは必読）

Mobile（`packages/native-ui`）のストーリーは **Web と同じ 1 つのカタログで動作する**。
「NativeWind v5 は Metro でしか動かない」「jsx-runtime が無いのでスタイルが当たらない」は
**いずれも誤り**（過去にそう判断して Mobile を無効化していた。詳細な調査記録は
`docs/_research/2026-08-12-nativewind-v5-storybook-web.md`）。

Web で className が効く仕組み:

1. `react-native-css` は `runtime.ts -> ./web` で **web 実装**に解決される
   （`runtime.native.ts -> ./native` が Metro/ネイティブ用。Metro が要るのはこちら）。
2. web 実装の `useCssElement` が className を react-native-web の **`$$css` エスケープハッチ**
   （`{ $$css: true, className: '...' }`）に載せる。
3. CSS 自体は **普通の Tailwind 出力**をそのまま使う。

この経路に乗せるために設定が 3 つ必要で、**どれか 1 つでも欠けると症状が変わる**:

| # | 設定 | 場所 | 欠けたときの症状 |
|---|------|------|-----------------|
| 1 | `react-native-css/babel` preset（import 書き換え） | `main.ts` の `pluginReactOptions.babel.presets` | className が **完全に無視**される（react-native-web が捨てる） |
| 2 | `@source "../packages/native-ui"` | `.storybook/storybook.css` | クラス名が CSS に生成されない |
| 3 | **レイヤー無し**の `@import "tailwindcss/utilities.css"` を globals.css より**前**に | `.storybook/storybook.css` | `rounded-md` / `h-9` は効くのに **`bg-primary` / `flex-row` だけ効かない** |

3 が特に分かりにくい。react-native-web は `<style id="react-native-stylesheet">` を
**`<head>` の先頭**に挿入し、その `.css-view-*` が RN 既定値
（`background-color: transparent` / `flex-direction: column`）を**レイヤー無し**で宣言する。
CSS のカスケードでは**レイヤー無しが全レイヤーより強い**ので、`@layer utilities` のままでは
詳細度も記述順も関係なく負ける。RNW が宣言していないプロパティ（border-radius / height）だけ
通るので「一部だけ効く」状態になる。

また `main.ts` の `exclude` で **`react-native-web` 本体を Babel 対象から外している**。
外さないと RNW 内部の相対 import まで `react-native-css/components/*` に書き換わって循環参照になり、
**本番ビルドだけ**が `Cannot access 'FlatList$1' before initialization` で全ストーリー落ちる
（`storybook build` は成功するのでブラウザで開くまで気づけない）。

> ⚠️ `.storybook/main.ts` / `.storybook/storybook.css` を変更したら、**`build-storybook` の成功だけで
> 判断せず、必ずブラウザでストーリーを開いて確認する**こと（上記のとおりビルドが通っても
> 実行時に落ちるパターンがある）。

## Expo アプリ（apps/mobile）のコンポーネントを載せるとき

`packages/native-ui`（共有 UI）だけでなく、**`apps/mobile/src` の FSD レイヤーも登録済み**
（`Apps/Mobile/*`）。Expo アプリ側にコンポーネントを足したら、同じ場所にストーリーを置けば
自動で拾われる。

### `@/` の衝突に注意（最重要）

**apps/web と apps/mobile はどちらも `@/` を使うが、指す先が違う。**

| アプリ | tsconfig | `@/shared/hooks` の解決先 |
|---|---|---|
| apps/web | `"@/*": ["./src/*"]` | `apps/web/src/shared/hooks` |
| apps/mobile | `"@/shared/*": ["./src/shared/*"]` | `apps/mobile/src/shared/hooks` |

Vite の `resolve.alias` はグローバルなので片方に固定すると、**もう片方が黙って別アプリの
同名モジュールに解決される**（エラーにならず「なぜか web の実装が動く」という壊れ方をする）。
`main.ts` の `fsdAliasPlugin` が **importer のパスを見て振り分けて**いる。
3 つ目のアプリを足すときはこのプラグインに 1 行追加すること。

### expo-* パッケージの扱い

| パッケージ | Storybook での扱い | 理由 |
|---|---|---|
| `expo-localization` | **そのまま動く** | `ExpoLocalization.js`（web）と `.native.js` を持つ |
| `expo-image` / `expo-haptics` / `expo-symbols` | そのまま解決される | web 実装またはフォールバックあり |
| **`expo-router`** | **モック**（`.storybook/mocks/expo-router.tsx`） | 内部の CJS `require()` で `ReferenceError: require is not defined` になる。カタログにアプリのルーティングを持ち込む意味も無い |
| `react-native-reanimated` | 動く（CSS アニメーションとして再生） | 実際のネイティブ挙動は実機で確認 |

`expo-router` のモックは **完全一致（`/^expo-router$/`）**で当てているので、
`expo-router/tabs` のようなサブパスは巻き込まれない。必要になったら
モックにエクスポートを足すか、サブパス用のモックを追加する。

### 意図的にカタログに載せていないもの

| 対象 | 理由 |
|---|---|
| `apps/mobile/src/views/*`（画面まるごと） | apps/web 側で Views を外しているのと同じ判断。カタログの対象は「部品」に絞る |
| `shared/ui/haptic-tab/HapticTab` | タブナビゲータに渡すボタンで、`BottomTabBarButtonProps` とタブナビゲータのコンテキストが前提。**視覚要素がほぼ無く、ハプティクスはブラウザで再現できない**ため、モックコストに見合わない。実機で確認する |

## TailwindCSS 4 統合

```typescript
// frontend/.storybook/main.ts viteFinal
const { default: tailwindcss } = await import("@tailwindcss/vite");
config.plugins ||= [];
config.plugins.push(tailwindcss());
```

CSS は `.storybook/storybook.css` でインポート:

```css
@import "tailwindcss";
@import "../packages/tokens/web.css";
```

## トラブルシューティング

### `process is not defined`

**原因**: Next.js Image が Node.js の `process` を参照

**解決**:

```typescript
// main.ts viteFinal
define: { 'process.env': {} }
```

### `React is not defined`

**原因**: `.tsx` ファイルで JSX を使用しているが、React が明示的にインポートされていない

**エラー例**:

```
ReferenceError: React is not defined
    at preview.decorators
```

**解決策 1**: React を明示的にインポート

```typescript
// ❌ BAD: React インポートなし
import type { ReactNode } from "react";

function Wrapper({ children }: { children: ReactNode }) {
  return <div>{children}</div>; // React is not defined エラー
}

// ✅ GOOD: React を明示的にインポート
import React, { type ReactNode } from "react";

function Wrapper({ children }: { children: ReactNode }) {
  return <div>{children}</div>;
}
```

**解決策 2**: createElement を使用（formatter / lint の自動修正がインポートを type に変換する場合）

```typescript
// 自動修正で `import React` が `import type React` に変換されてしまう場合
import { createElement, Fragment, type ReactNode } from "react";

function Wrapper({ children }: { children: ReactNode }) {
  return createElement(Fragment, null, children);
}
```

**注意**: `preview.tsx` や `.tsx` モックファイルでは React ランタイムが必要。

---

### `__dirname is not defined`

**エラー**:

```
ReferenceError: __dirname is not defined
    at node_modules/next/dist/compiled/@opentelemetry/api/index.js
```

**原因**: `next/cache` 等のサーバーサイド専用モジュールが `__dirname` を使用している

**解決**: `next/cache` をモック化

1. モックファイルを作成:

```typescript
// frontend/.storybook/mocks/next-cache.ts
export const revalidatePath = (_path: string): void => {};
export const revalidateTag = (_tag: string): void => {};
export const unstable_cache = <T extends (...args: unknown[]) => unknown>(
  fn: T
): T => fn;
export const unstable_noStore = (): void => {};
export const cache = <T extends (...args: unknown[]) => unknown>(fn: T): T =>
  fn;
```

2. `main.ts` にエイリアスを追加:

```typescript
'next/cache': join(__dirname, './mocks/next-cache.ts'),
```

---

### `next-intl/routing` が解決できない

**エラー**:

```
Failed to resolve import "next-intl/routing"
```

**原因**: `next-intl/routing` が `next/cache` に依存しており、サーバーサイド専用

**解決**: `next-intl/routing` と関連モジュールをモック化

```typescript
// main.ts エイリアス
'next-intl': join(__dirname, './mocks/next-intl.tsx'),
'next-intl/server': join(__dirname, './mocks/next-intl.tsx'),
'next-intl/routing': join(__dirname, './mocks/next-intl.tsx'),
'next-intl/navigation': join(__dirname, './mocks/next-intl.tsx'),
'next/cache': join(__dirname, './mocks/next-cache.ts'),
```

**モック内容** (`next-intl.tsx` に追加):

```typescript
export const defineRouting = <
  T extends { locales: readonly string[]; defaultLocale: string }
>(
  config: T
) => config;

export const createNavigation = () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
});
```

---

### アクションのスパイ（fn）

**Storybook 11 では `storybook/test` からインポート**:

```typescript
// ✅ GOOD: Storybook 11 推奨
import { fn } from "storybook/test";

export const Example: Story = {
  args: {
    onClick: fn(),
    onSubmit: fn(),
  },
};

// ❌ BAD: 古いパッケージ（Storybook 8用）
import { fn } from "@storybook/test";
```

**`fn()` のメリット**:

- Actions パネルでイベント呼び出しを確認可能
- Play function でのテスト・アサーションが可能
- `mockReturnValue()`, `mockResolvedValue()` 等のモック機能

**Play function 例**:

```typescript
import { fn, expect, userEvent, within } from "storybook/test";

export const ClickTest: Story = {
  args: {
    onClick: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onClick).toHaveBeenCalled();
  },
};
```

---

### `Failed to fetch dynamically imported module`

**エラー**:

```
Failed to fetch dynamically imported module: http://localhost:6006/path/to/story.tsx
```

**原因**: Story ファイルまたはその依存関係のインポートに問題がある

**デバッグ手順**:

1. **コンテナログを確認**:

   ```bash
   docker logs storybook --tail 100
   ```

2. **実際のエラーを特定**: ログに詳細なエラーメッセージが表示される

   ```
   Failed to resolve import "XXXXX" from "path/to/file.tsx"
   ```

3. **依存関係を追跡**: コンポーネントの import チェーンを確認

   - Story → コンポーネント → entities/features → hooks → 外部パッケージ

4. **エイリアス/モックを追加**: 必要に応じて `main.ts` にエイリアスを追加

---

### Vite エイリアスの順序問題（CRITICAL）

**エラー**:

```
[vite:load-fallback] Could not load ./.storybook/mocks/next-intl.tsx/routing
ENOTDIR: not a directory
```

**原因**: Vite のオブジェクト形式エイリアスでは解決順序が保証されない。`next-intl` が `next-intl/routing` より先にマッチすると、`./mocks/next-intl.tsx` + `/routing` = `./mocks/next-intl.tsx/routing` を探してしまう。

**解決**: **配列形式**でエイリアスを定義し、**より具体的なパスを先に**記述する。

```typescript
// ❌ BAD: オブジェクト形式（順序が保証されない）
resolve: {
  alias: {
    'next-intl': join(__dirname, './mocks/next-intl.tsx'),
    'next-intl/routing': join(__dirname, './mocks/next-intl.tsx'),  // マッチしない可能性
  },
}

// ✅ GOOD: 配列形式（順序が保証される）
resolve: {
  alias: [
    // より具体的なパスを先に
    { find: 'next-intl/navigation', replacement: join(__dirname, './mocks/next-intl.tsx') },
    { find: 'next-intl/routing', replacement: join(__dirname, './mocks/next-intl.tsx') },
    { find: 'next-intl/server', replacement: join(__dirname, './mocks/next-intl.tsx') },
    // 一般的なパスを後に
    { find: 'next-intl', replacement: join(__dirname, './mocks/next-intl.tsx') },
  ],
}
```

**ルール**:

1. **サブパスを持つモジュール**（`next-intl/routing`, `@workspace/ui` 等）は配列形式で定義
2. **具体的なパス → 一般的なパス**の順に並べる
3. 同様のパターン: `@/shared/lib/i18n` → `@`, `@workspace/ui` → `@workspace`

---

### ワークスペースパッケージが解決できない

**エラー**:

```
Failed to resolve import "@workspace/query"
Failed to resolve import "@workspace/client-supabase/client"
```

**原因**: Storybook の Vite 設定にワークスペースエイリアスがない

**解決**: `main.ts` の `viteFinal` でエイリアスを追加

```typescript
// frontend/.storybook/main.ts
async viteFinal(config) {
  return mergeConfig(config, {
    resolve: {
      alias: {
        // Workspace packages
        '@workspace/ui': join(__dirname, '../packages/ui'),
        '@workspace/native-ui': join(__dirname, '../packages/native-ui'),
        '@workspace/tokens': join(__dirname, '../packages/tokens/src'),
        '@workspace/query': join(__dirname, '../packages/query'),
        '@workspace/client-supabase/client': join(__dirname, './mocks/workspace-client-supabase.ts'),
        // ...
      },
    },
  })
}
```

---

### TanStack Query フックがエラーになる

**エラー**:

```
No QueryClient set, use QueryClientProvider to set one
```

**原因**: TanStack Query のフックが QueryClient なしで呼び出されている

**解決**: `preview.tsx` で QueryClientProvider をグローバルデコレータとして設定

```typescript
// frontend/.storybook/preview.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { type ReactNode } from "react";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: Infinity,
    },
  },
});

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

const preview: Preview = {
  decorators: [
    (Story) => (
      <Providers>
        <Story />
      </Providers>
    ),
  ],
};
```

---

### アイコンが文字で表示される

**原因**: Google Fonts が読み込まれていないか、Material Symbols を使用している

**解決**: Lucide React に移行。`packages/ui/components/icon/icon.tsx` を確認。

---

## Server Component の扱い

**重要**: Server Component（`async` 関数）は Storybook で直接 Story 化できない。

### 対処方法

1. **子コンポーネントを個別に Story 化**

   - Server Component 内の Client Component を抽出
   - 各 Client Component に Story を作成

2. **例**: HomePage (Server) → ActiveQuestsSection (Client)

   ```typescript
   // ❌ BAD: Server Component を Story 化しようとする
   // HomePage.stories.tsx - async 関数はエラー

   // ✅ GOOD: 子の Client Component を Story 化
   // active-quests-section.stories.tsx
   ```

## ベストプラクティス

### ビルドチェック（MANDATORY）

**重要**: Story 追加・変更後は **ビルドチェックを実行する**。UI でのデバッグは非効率。

```bash
# ビルドチェック (devenv script、PATH 直結)
build-storybook
```

ビルドエラーがあれば、詳細なエラーメッセージがターミナルに表示される。

**キャッシュクリアが必要な場合**:

```bash
# devenv shell 内で
rm -rf "$DEVENV_ROOT"/frontend/node_modules/.cache/storybook "$DEVENV_ROOT"/frontend/node_modules/.vite
stop && devenv up    # 再起動して Storybook を作り直し
```

---

### レスポンシブ確認は Viewport ツールを使用

**MANDATORY**: モバイルビュー用の Story は作成しない。Storybook の Viewport ツールを使用する。

```typescript
// ❌ BAD: モバイル用 Story を作成
export const MobileView: Story = {
  parameters: {
    viewport: { defaultViewport: "mobile1" },
  },
};

export const TabletView: Story = {
  parameters: {
    viewport: { defaultViewport: "tablet" },
  },
};

// ✅ GOOD: Storybook ツールバーの Viewport ボタンで切り替え
// → Story は作成しない。ユーザーが自由にビューポートを変更可能
```

**例外**: モバイル専用コンポーネント（bottom-nav 等）は**コンポーネント自体**の Story を作成する。

```typescript
// ✅ GOOD: モバイル専用コンポーネントの Story
// bottom-nav.stories.tsx
export const Default: Story = {}  // コンポーネント自体の Story

// ❌ BAD: 他コンポーネントの「モバイル表示版」Story
// app-shell.stories.tsx
export const MobileView: Story = { ... }  // これは不要
```

---

## チェックリスト

新しい Story を追加する前に確認:

### Storybook 11 準拠（CRITICAL）

- [ ] `fn()` は `storybook/test` からインポート（`import { fn } from "storybook/test"`）
- [ ] `@storybook/test` は使用していない（非推奨）
- [ ] `@storybook/addon-actions` は使用していない（非推奨）
- [ ] イベントハンドラーは `args` で `fn()` を定義（`argTypes: { onClick: { action: "clicked" } }` は使用禁止）
- [ ] Play function のユーティリティは `storybook/test` から統一インポート

### 必須

- [ ] Story の `title` が FSD 構造に準拠している
- [ ] JSX を使用するファイルで `React` をインポートしている
- [ ] Server Component ではなく Client Component を Story 化している
- [ ] MobileView / TabletView 用の Story を作成していない（Viewport ツールを使用）

### 依存関係

- [ ] 必要なワークスペースパッケージのエイリアスが `main.ts` にある
- [ ] 外部依存（Supabase, next-intl 等）のモックがある
- [ ] TanStack Query を使用する場合、`preview.tsx` に QueryClientProvider がある

### UI/スタイル

- [ ] Lucide React アイコンを使用している（Material Symbols ではない）
- [ ] TailwindCSS スタイルが適用されている
- [ ] HMR が動作している（ファイル変更で自動リロード）

### ビルドチェック

- [ ] Story 追加・変更後は `build-storybook` でビルドチェック
- [ ] **`build-storybook` の後に `devenv shell -P store-listing -- storybook-smoke` で実際に描画されることを確認**（ビルド成功は動作保証にならない）
- [ ] 設定変更後は `cd frontend && rm -rf node_modules/.cache/storybook node_modules/.vite` でキャッシュクリア後に再起動
- [ ] 開発中のエラー確認は `frontend` のターミナルログでリアルタイム監視
