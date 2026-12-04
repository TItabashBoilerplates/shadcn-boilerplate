import { bindings, defineConfig } from 'cf/config'

import { d1Binding, isDeployMode, resourceName } from '../../scripts/deploy-target.ts'
import pkg from './package.json' with { type: 'json' }
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

// 子システム雛形: 親（Supabase Auth）が発行した JWT を JWKS で検証し、自分のデータは D1 に持つ。
// SUPABASE_URL は公開値（秘密ではない）なので text binding にする。ローカルは supabase start の既定値。
// デプロイ先の mode で未設定のまま進めると、ローカルの URL を配ってしまうので止める。
const LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321'

export default defineConfig(({ mode }) => {
  const supabaseUrl =
    process.env.SUPABASE_URL ?? (isDeployMode(mode) ? undefined : LOCAL_SUPABASE_URL)
  if (!supabaseUrl)
    throw new Error(
      `SUPABASE_URL が未設定（mode: ${mode}）。CI では GitHub Environment variable から渡す`
    )
  return {
    worker: {
      name: resourceName('supabase-child', mode),
      compatibilityDate: '2026-11-27',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint,
      observability: { enabled: true },
      env: {
        SUPABASE_URL: bindings.text(supabaseUrl),
        DB: bindings.d1(d1Binding(pkg.cloudflare.d1, mode)),
      },
    },
  }
})
