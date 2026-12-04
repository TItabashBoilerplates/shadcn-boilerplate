import { defineConfig } from 'vite-plus'

import { fmt, lint } from '../frontend/tooling/vite-plus/shared'

// drizzle/ は独立した Bun workspace。format / lint は frontend・cloudflare と同じ設定（テストは bun test）。
export default defineConfig({ fmt, lint })
