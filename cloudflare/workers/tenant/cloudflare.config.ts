import { bindings, defineConfig, exports } from 'cf/config'

import { resourceName } from '../../scripts/deploy-target.ts'
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

// テナントごとの DB（tenant_isolation: database）の雛形。1 テナント = SQLite-backed Durable Object 1 つ。
// D1 と違い binding は 1 つで済み、テナント数の上限も無い（D1 は binding 約 5,000 / Worker）。
export default defineConfig(({ mode }) => {
  const name = resourceName('tenant', mode)
  return {
    worker: {
      name,
      compatibilityDate: '2026-11-27',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint,
      observability: { enabled: true },
      exports: {
        TenantDatabase: exports.durableObject({ storage: 'sqlite' }),
      },
      env: {
        TENANT_DB: bindings.durableObject({ worker: name, exportName: 'TenantDatabase' }),
      },
    },
  }
})
