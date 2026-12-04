import { defineConfig } from 'vite-plus'

import { fmt, lint } from '../frontend/tooling/vite-plus/shared'

// cloudflare/ は独立した Bun workspace。format / lint は frontend・drizzle と同じ設定。
export default defineConfig({
  fmt,
  lint,
  test: {
    // Worker ごとに workerd（cloudflareTest）で走る。scripts/ は Node で走る運用スクリプトのテスト
    projects: ['workers/*', { test: { name: 'scripts', include: ['scripts/**/*.test.ts'] } }],
  },
})
