import { applyD1Migrations, type D1Migration, env, reset } from 'cloudflare:test'
import { afterEach, beforeEach } from 'vite-plus/test'

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[]
    }
  }
}

// テストごとに保存データを消し（reset）、空の DB にマイグレーションを当て直す
beforeEach(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
})

afterEach(async () => {
  await reset()
})
