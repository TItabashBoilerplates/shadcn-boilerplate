import path from 'node:path'

import { defineConfig } from 'vite-plus'

import { fmt, lint } from './tooling/vite-plus/shared'

// apps/{web,mobile,desktop} は FSD 境界と plugin がアプリごとに違うため、各アプリの
// oxlint.config.mjs（`vp lint -c`）で検査する。ここではそれ以外（packages / tooling / policy 等）を見る。
const APPS_WITH_OWN_LINT = ['apps/web/**', 'apps/mobile/**', 'apps/desktop/**']
const src = (dir: string) => path.resolve(import.meta.dirname, dir)

// Storybook（builder-vite）もこのファイルを読むので、plugins / resolve は置かない（Storybook 側で解決する）。
export default defineConfig({
  fmt,
  lint: { ...lint, ignorePatterns: [...(lint.ignorePatterns ?? []), ...APPS_WITH_OWN_LINT] },
  test: {
    environment: 'node',
    globals: true,
    alias: {
      '@': src('./apps/web/src'),
      '@workspace/app': src('./packages/app'),
      '@workspace/ui': src('./packages/ui'),
      '@workspace/native-ui': src('./packages/native-ui'),
      '@workspace/auth': src('./packages/auth'),
      '@workspace/types': src('./packages/types'),
      '@workspace/client-supabase': src('./packages/client/supabase'),
      '@workspace/logger': src('./packages/logger'),
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', '.next/', '**/*.config.*', '**/dist/', '**/coverage/**'],
    },
  },
  run: {
    tasks: {
      'storybook:build': {
        command: 'storybook build',
        dependsOn: ['@workspace/tokens#build'],
      },
    },
  },
})
