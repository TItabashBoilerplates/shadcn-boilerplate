import { bindings, defineConfig, exports } from 'cf/config'

import { resourceName } from '../../scripts/deploy-target.ts'
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

// Agents SDK / Durable Objects 雛形。Agent 1 クラス = SQLite-backed Durable Object 1 クラス。
// インスタンス（ユーザー・会話など）ごとに独立した状態と SQLite を持つ。
export default defineConfig(({ mode }) => {
  const name = resourceName('agent', mode)
  return {
    worker: {
      name,
      compatibilityDate: '2026-11-27',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint,
      observability: { enabled: true },
      exports: {
        Counter: exports.durableObject({ storage: 'sqlite' }),
      },
      env: {
        Counter: bindings.durableObject({ worker: name, exportName: 'Counter' }),
      },
    },
  }
})
