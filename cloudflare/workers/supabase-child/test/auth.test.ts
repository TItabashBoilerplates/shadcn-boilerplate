import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { describe, expect, it } from 'vite-plus/test'

import { InvalidTokenError, verifySupabaseToken } from '../src/auth.ts'

const SUPABASE_URL = 'https://project-ref.supabase.co'
const ISSUER = `${SUPABASE_URL}/auth/v1`

async function setup() {
  const { publicKey, privateKey } = await generateKeyPair('ES256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'ES256' }
  const keySet = createLocalJWKSet({ keys: [jwk] })
  const sign = (
    claims: Record<string, unknown>,
    options: { issuer?: string; expiresIn?: string } = {}
  ) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
      .setIssuer(options.issuer ?? ISSUER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? '5m')
      .sign(privateKey)
  return { keySet, sign }
}

describe('verifySupabaseToken', () => {
  it('Supabase が発行した有効なトークンから userId を取り出す', async () => {
    const { keySet, sign } = await setup()
    const token = await sign({ sub: 'user-1', role: 'authenticated' })
    await expect(
      verifySupabaseToken(`Bearer ${token}`, { supabaseUrl: SUPABASE_URL, keySet })
    ).resolves.toEqual({
      userId: 'user-1',
    })
  })

  it.each([
    ['ヘッダが無い', undefined],
    ['Bearer でない', 'Basic abc'],
    ['署名が壊れている', 'Bearer a.b.c'],
  ])('%s → InvalidTokenError', async (_label, header) => {
    const { keySet } = await setup()
    await expect(
      verifySupabaseToken(header, { supabaseUrl: SUPABASE_URL, keySet })
    ).rejects.toThrow(InvalidTokenError)
  })

  it('別プロジェクトの issuer は拒否する', async () => {
    const { keySet, sign } = await setup()
    const token = await sign(
      { sub: 'user-1', role: 'authenticated' },
      { issuer: 'https://other.supabase.co/auth/v1' }
    )
    await expect(
      verifySupabaseToken(`Bearer ${token}`, { supabaseUrl: SUPABASE_URL, keySet })
    ).rejects.toThrow(InvalidTokenError)
  })

  it('期限切れは拒否する', async () => {
    const { keySet, sign } = await setup()
    const token = await sign({ sub: 'user-1', role: 'authenticated' }, { expiresIn: '-1m' })
    await expect(
      verifySupabaseToken(`Bearer ${token}`, { supabaseUrl: SUPABASE_URL, keySet })
    ).rejects.toThrow(InvalidTokenError)
  })

  it('anon ロール（未ログイン）は拒否する', async () => {
    const { keySet, sign } = await setup()
    const token = await sign({ sub: 'user-1', role: 'anon' })
    await expect(
      verifySupabaseToken(`Bearer ${token}`, { supabaseUrl: SUPABASE_URL, keySet })
    ).rejects.toThrow(InvalidTokenError)
  })
})
