import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vite-plus/test'

/**
 * 課金の環境（production / sandbox）と Stripe のキーの決め方を、1 か所に固定する。
 * 設計: docs/designs/verification-mode.md。
 *
 * 壊れてもビルド・型・単体テストは通る（環境変数は文字列）。気づくのは「検証用のユーザーの決済が
 * 本番に飛んだ」「本番のユーザーがテストのキーで決済しようとした」とき。だから静的に止める。
 *
 * 守ること:
 *   1. 環境と Stripe のキー・Webhook 署名鍵を環境変数から読むのは `environment.ts` だけ
 *   2. Stripe の Webhook の署名検証は `verifyStripeWebhook` を通す（環境の突き合わせを飛ばさない）
 *   3. Edge Functions は検証フラグの表を直接読まない（財布の環境は `billingEnvironmentOf` が決める）
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..', '..')
const RESOLVER = 'supabase/functions/shared/billing/environment.ts'

const SOURCE_DIRS = [
  'supabase/functions',
  'frontend',
  'backend-py',
  'cloudflare',
  'drizzle',
  'scripts',
]
const SOURCE_FILE = /\.(?:ts|tsx|mts|js|mjs|py)$/
const NOT_SOURCE =
  /(?:\.test\.|\.stories\.|\/policy\/|\/shared\/drizzle\/|\/shared\/types\/|\/generated\/)/

const listed = spawnSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...SOURCE_DIRS],
  { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
)

const files = listed.stdout
  .split('\n')
  .filter((path) => SOURCE_FILE.test(path) && !NOT_SOURCE.test(path))
  .map((path) => ({ path, text: readFileSync(join(REPO_ROOT, path), 'utf8') }))

function pathsMatching(pattern: RegExp, within = ''): string[] {
  return files
    .filter(({ path, text }) => path.startsWith(within) && pattern.test(text))
    .map(({ path }) => path)
}

describe('課金の環境', () => {
  it('検査対象のソースを列挙できている', () => {
    expect(listed.status).toBe(0)
    expect(files.map(({ path }) => path)).toContain(RESOLVER)
  })

  it('環境と Stripe のキー・署名鍵を読むのは environment.ts だけ', () => {
    expect(
      pathsMatching(
        /\b(?:STRIPE_(?:VERIFICATION_)?(?:SECRET_KEY|WEBHOOK_SECRET)|BILLING_ENVIRONMENT)\b/
      )
    ).toEqual([RESOLVER])
  })

  it('Stripe の Webhook の署名検証は verifyStripeWebhook を通す', () => {
    expect(pathsMatching(/\bconstructEvent(?:Async)?\b/)).toEqual([RESOLVER])
  })

  it('Edge Functions は検証フラグの表を直接読まない', () => {
    expect(pathsMatching(/['"]account_flags['"]|\baccountFlags\b/, 'supabase/functions/')).toEqual(
      []
    )
  })
})
