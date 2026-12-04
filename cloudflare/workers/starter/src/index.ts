import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'

import { clampLimit, decodeCursor, encodeCursor, InvalidCursorError } from './pagination.ts'

type NoteRow = { id: string; body: string; created_at: string }

const app = new Hono<{ Bindings: Cloudflare.Env }>()

app.get('/healthcheck', (c) => c.json({ status: 'ok' }))

// ----- D1: ノート（keyset ページング） -----
app.get('/notes', async (c) => {
  const limit = clampLimit(c.req.query('limit'))
  const rawCursor = c.req.query('cursor')
  let cursor: ReturnType<typeof decodeCursor> | null = null
  try {
    cursor = rawCursor ? decodeCursor(rawCursor) : null
  } catch (error: unknown) {
    if (error instanceof InvalidCursorError)
      throw new HTTPException(400, { message: error.message })
    throw error
  }

  // limit + 1 件取って次ページの有無を判定する（総数は数えない）
  const statement = cursor
    ? c.env.DB.prepare(
        `SELECT id, body, created_at FROM notes
         WHERE (created_at, id) < (?1, ?2)
         ORDER BY created_at DESC, id DESC LIMIT ?3`
      ).bind(cursor.createdAt, cursor.id, limit + 1)
    : c.env.DB.prepare(
        'SELECT id, body, created_at FROM notes ORDER BY created_at DESC, id DESC LIMIT ?1'
      ).bind(limit + 1)
  const { results } = await statement.all<NoteRow>()

  const page = results.slice(0, limit)
  const last = page.at(-1)
  return c.json({
    items: page.map((row) => ({ id: row.id, body: row.body, createdAt: row.created_at })),
    nextCursor:
      results.length > limit && last
        ? encodeCursor({ createdAt: last.created_at, id: last.id })
        : null,
  })
})

app.post('/notes', async (c) => {
  const { body } = await c.req.json<{ body?: unknown }>()
  if (typeof body !== 'string' || body.length < 1 || body.length > 2000) {
    throw new HTTPException(400, { message: 'body は 1〜2000 文字の文字列' })
  }
  const note = { id: crypto.randomUUID(), body, createdAt: new Date().toISOString() }
  await c.env.DB.prepare('INSERT INTO notes (id, body, created_at) VALUES (?1, ?2, ?3)')
    .bind(note.id, note.body, note.createdAt)
    .run()
  return c.json(note, 201)
})

// ----- R2: ファイル -----
app.put('/files/:key', async (c) => {
  const contentType = c.req.header('content-type') ?? 'application/octet-stream'
  await c.env.FILES.put(c.req.param('key'), c.req.raw.body, { httpMetadata: { contentType } })
  return c.body(null, 201)
})

app.get('/files/:key', async (c) => {
  const object = await c.env.FILES.get(c.req.param('key'))
  if (!object) return c.notFound()
  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('etag', object.httpEtag)
  return new Response(object.body, { headers })
})

// ----- KV: フラグ（読み取り専用。書き込みは管理側で行う） -----
app.get('/flags/:key', async (c) => {
  const key = c.req.param('key')
  const value = await c.env.FLAGS.get(key)
  if (value === null) return c.notFound()
  return c.json({ key, value })
})

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status)
  console.error('Unhandled error', error)
  return c.json({ error: 'Internal Server Error' }, 500)
})

export default app satisfies ExportedHandler<Cloudflare.Env>
