import { bindings, defineConfig } from 'cf/config'

import { d1Binding, resourceName } from '../../scripts/deploy-target.ts'
import pkg from './package.json' with { type: 'json' }
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

// 最小の Worker 雛形: D1（SQL）/ KV（設定・フラグ）/ R2（ファイル）の binding 例。
// KV / R2 のように id を書かない binding は `cf deploy` が初回に自動で作成する（id は config に書き戻されない）。
// mode（production / staging / dev）ごとに別の Worker・D1・R2 になる（scripts/deploy-target.ts）。
export default defineConfig(({ mode }) => ({
  worker: {
    name: resourceName('starter', mode),
    compatibilityDate: '2026-11-27',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint,
    observability: { enabled: true },
    env: {
      DB: bindings.d1(d1Binding(pkg.cloudflare.d1, mode)),
      FLAGS: bindings.kv(),
      FILES: bindings.r2({ name: resourceName('starter-files', mode) }),
    },
  },
}))
