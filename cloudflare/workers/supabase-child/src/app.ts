import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { JWTVerifyGetKey } from 'jose'

import { InvalidTokenError, remoteKeySet, verifySupabaseToken } from './auth.ts'

type Env = { Bindings: Cloudflare.Env; Variables: { userId: string } }

/** keySet はテストでローカル鍵に差し替える。本番は SUPABASE_URL の JWKS */
export function createApp(options: { keySet?: JWTVerifyGetKey } = {}) {
  const app = new Hono<Env>()

  app.get('/healthcheck', (c) => c.json({ status: 'ok' }))

  app.use('*', async (c, next) => {
    const keySet = options.keySet ?? remoteKeySet(c.env.SUPABASE_URL)
    try {
      const { userId } = await verifySupabaseToken(c.req.header('authorization'), {
        supabaseUrl: c.env.SUPABASE_URL,
        keySet,
      })
      c.set('userId', userId)
    } catch (error: unknown) {
      if (error instanceof InvalidTokenError) {
        console.warn('Rejected token', { reason: error.message })
        throw new HTTPException(401, { message: 'Unauthorized' })
      }
      throw error
    }
    await next()
  })

  app.get('/me', (c) => c.json({ userId: c.get('userId') }))

  app.get('/preferences', async (c) => {
    const row = await c.env.DB.prepare('SELECT data FROM preferences WHERE user_id = ?1')
      .bind(c.get('userId'))
      .first<{ data: string }>()
    return c.json(row ? (JSON.parse(row.data) as Record<string, unknown>) : {})
  })

  app.put('/preferences', async (c) => {
    const data = await c.req.json<unknown>()
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      throw new HTTPException(400, { message: 'JSON オブジェクトを送る' })
    }
    await c.env.DB.prepare(
      `INSERT INTO preferences (user_id, data, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
    )
      .bind(c.get('userId'), JSON.stringify(data), new Date().toISOString())
      .run()
    return c.json(data)
  })

  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status)
    console.error('Unhandled error', error)
    return c.json({ error: 'Internal Server Error' }, 500)
  })

  return app
}
