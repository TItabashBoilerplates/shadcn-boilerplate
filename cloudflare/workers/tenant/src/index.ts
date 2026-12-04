import { DurableObject } from 'cloudflare:workers'

// テナントごとの DB（1 テナント = SQLite-backed Durable Object 1 つ。idFromName(tenantId)）。
// 公式: Rules of Durable Objects の "Per-entity storage — Each user, tenant, or resource needs its own
// isolated database"。https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/
//
// テナント ID はこの Worker では決めない。認証を持つ Worker（API）が JWT 等から解決し、
// service binding の RPC で渡す（URL や body のテナント ID を信用しない。platform.md §4.1）。

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

// スキーマのマイグレーション。追加のみ（後方互換）で、末尾に足していく。
// DO の SQLite は PRAGMA user_version が使えないので、適用済みの番号を表で持つ（公式の推奨パターン）。
const MIGRATIONS: string[] = [
  `CREATE TABLE notes (
     id TEXT PRIMARY KEY,
     body TEXT NOT NULL CHECK (length(trim(body)) > 0),
     created_at TEXT NOT NULL
   );
   CREATE INDEX notes_created_at_id ON notes (created_at DESC, id DESC);`,
]

export type Note = { id: string; body: string; createdAt: string }
export type NotePage = { items: Note[]; nextCursor: string | null }
type Cursor = { createdAt: string; id: string }

export class TenantDatabase extends DurableObject<Cloudflare.Env> {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env)
    // 最初のリクエストより前にスキーマを揃える（I/O を跨がない同期処理だけを入れる）
    ctx.blockConcurrencyWhile(async () => this.migrate())
  }

  private migrate(): void {
    const sql = this.ctx.storage.sql
    sql.exec('CREATE TABLE IF NOT EXISTS _sql_schema_migrations (id INTEGER PRIMARY KEY)')
    const applied = sql
      .exec<{ version: number }>(
        'SELECT COALESCE(MAX(id), 0) AS version FROM _sql_schema_migrations'
      )
      .one().version
    this.ctx.storage.transactionSync(() => {
      for (const [index, statement] of MIGRATIONS.entries()) {
        const version = index + 1
        if (version <= applied) continue
        sql.exec(statement)
        sql.exec('INSERT INTO _sql_schema_migrations (id) VALUES (?)', version)
      }
    })
  }

  // 想定内の入力（空の本文）は例外にせず戻り値で表す（DO の RPC で throw すると呼び出し側が未処理例外になる）
  createNote(body: string): { ok: true; note: Note } | { ok: false; error: 'empty_body' } {
    if (body.trim() === '') return { ok: false, error: 'empty_body' }
    const note: Note = { id: crypto.randomUUID(), body, createdAt: new Date().toISOString() }
    this.ctx.storage.sql.exec(
      'INSERT INTO notes (id, body, created_at) VALUES (?, ?, ?)',
      note.id,
      note.body,
      note.createdAt
    )
    return { ok: true, note }
  }

  /** 新しい順の keyset ページング（created_at, id）。cursor は不透明な文字列として扱わせる */
  listNotes({ limit, cursor }: { limit?: number; cursor?: string | null }): NotePage {
    const size = Math.min(Math.max(Math.trunc(limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT)
    const after = cursor ? (JSON.parse(atob(cursor)) as Cursor) : null
    const rows = this.ctx.storage.sql
      .exec<{ id: string; body: string; created_at: string }>(
        after
          ? `SELECT id, body, created_at FROM notes
             WHERE created_at < ?1 OR (created_at = ?1 AND id < ?2)
             ORDER BY created_at DESC, id DESC LIMIT ?3`
          : 'SELECT id, body, created_at FROM notes ORDER BY created_at DESC, id DESC LIMIT ?3',
        ...(after ? [after.createdAt, after.id, size] : [null, null, size])
      )
      .toArray()
    const items = rows.map((row) => ({ id: row.id, body: row.body, createdAt: row.created_at }))
    const last = items.at(-1)
    return {
      items,
      nextCursor:
        items.length === size && last
          ? btoa(JSON.stringify({ createdAt: last.createdAt, id: last.id } satisfies Cursor))
          : null,
    }
  }
}

export default {
  // 公開の HTTP 経路は持たない。他の Worker から service binding で TenantDatabase を使う
  async fetch() {
    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Cloudflare.Env>
