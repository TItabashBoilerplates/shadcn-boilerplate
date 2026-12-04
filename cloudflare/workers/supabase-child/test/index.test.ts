import { env } from 'cloudflare:test'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vite-plus/test'

import { createApp } from '../src/app.ts'

let app: ReturnType<typeof createApp>
let tokenFor: (sub: string) => Promise<string>

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('ES256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'ES256' }
  app = createApp({ keySet: createLocalJWKSet({ keys: [jwk] }) })
  tokenFor = (sub) =>
    new SignJWT({ sub, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'k' })
      .setIssuer(`${env.SUPABASE_URL}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(privateKey)
})

async function call(path: string, init: RequestInit & { user?: string } = {}) {
  const headers = new Headers(init.headers)
  if (init.user) headers.set('authorization', `Bearer ${await tokenFor(init.user)}`)
  return app.request(path, { ...init, headers }, env)
}

describe('認証', () => {
  it('トークンが無いと 401', async () => {
    expect((await call('/me')).status).toBe(401)
  })

  it('/me は JWT の sub を返す', async () => {
    const res = await call('/me', { user: 'user-1' })
    expect(await res.json()).toEqual({ userId: 'user-1' })
  })
})

describe('preferences（子システムのデータ / D1）', () => {
  it('未設定なら空オブジェクト', async () => {
    const res = await call('/preferences', { user: 'user-1' })
    expect(await res.json()).toEqual({})
  })

  it('自分の設定だけを保存・取得する（他ユーザーからは見えない）', async () => {
    const put = await call('/preferences', {
      user: 'user-1',
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ theme: 'dark' }),
    })
    expect(put.status).toBe(200)

    expect(await (await call('/preferences', { user: 'user-1' })).json()).toEqual({ theme: 'dark' })
    expect(await (await call('/preferences', { user: 'user-2' })).json()).toEqual({})
  })

  it('オブジェクト以外は 400', async () => {
    const res = await call('/preferences', {
      user: 'user-1',
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(['x']),
    })
    expect(res.status).toBe(400)
  })
})
