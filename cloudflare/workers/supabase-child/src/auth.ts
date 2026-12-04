import { createRemoteJWKSet, errors, type JWTVerifyGetKey, jwtVerify } from 'jose'

// Supabase Auth の JWT を、共有シークレットではなく公開鍵（JWKS）で検証する。
// 出典: https://supabase.com/docs/guides/auth/jwts（iss + /.well-known/jwks.json / jose の例）

export class InvalidTokenError extends Error {}

export type VerifyOptions = { supabaseUrl: string; keySet: JWTVerifyGetKey }

/** JWKS は isolate の寿命の間キャッシュする（jose がキー取得をキャッシュ・kid 不一致時に再取得する） */
const remoteKeySets = new Map<string, JWTVerifyGetKey>()

export function remoteKeySet(supabaseUrl: string): JWTVerifyGetKey {
  let keySet = remoteKeySets.get(supabaseUrl)
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json', supabaseUrl))
    remoteKeySets.set(supabaseUrl, keySet)
  }
  return keySet
}

export async function verifySupabaseToken(
  authorization: string | undefined,
  { supabaseUrl, keySet }: VerifyOptions
): Promise<{ userId: string }> {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1]
  if (!token) throw new InvalidTokenError('Authorization: Bearer <token> が無い')

  try {
    const { payload } = await jwtVerify(token, keySet, {
      issuer: new URL('/auth/v1', supabaseUrl).toString(),
      audience: 'authenticated',
    })
    // anon key で発行されたトークン（未ログイン）は子システムの利用者として扱わない
    if (payload.role !== 'authenticated' || typeof payload.sub !== 'string') {
      throw new InvalidTokenError('ログイン済みユーザーのトークンではない')
    }
    return { userId: payload.sub }
  } catch (error: unknown) {
    if (error instanceof InvalidTokenError) throw error
    if (error instanceof errors.JOSEError) throw new InvalidTokenError(error.code, { cause: error })
    throw error
  }
}
