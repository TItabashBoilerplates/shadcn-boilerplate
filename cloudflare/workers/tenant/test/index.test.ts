import { env, SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vite-plus/test'

import type { TenantDatabase } from '../src/index.ts'

// 自 Worker 内のクラスを名前で参照する binding は生成型でクラスまで推論されないので明示する。
const tenants = env.TENANT_DB as DurableObjectNamespace<TenantDatabase>
const tenant = (id: string) => tenants.get(tenants.idFromName(id))

describe('TenantDatabase（1 テナント = 1 つの SQLite）', () => {
  it('テナントごとにデータが分離される', async () => {
    await tenant('acme').createNote('acme のメモ')
    await tenant('globex').createNote('globex のメモ')

    const acme = await tenant('acme').listNotes({ limit: 10 })
    expect(acme.items.map((n) => n.body)).toEqual(['acme のメモ'])
  })

  it('keyset ページングで重複・欠落なく全件を辿れる', async () => {
    const db = tenant('paging')
    for (const body of ['1', '2', '3', '4', '5']) await db.createNote(body)

    const seen: string[] = []
    let cursor: string | null = null
    do {
      const page: Awaited<ReturnType<TenantDatabase['listNotes']>> = await db.listNotes({
        limit: 2,
        cursor,
      })
      expect(page.items.length).toBeLessThanOrEqual(2)
      seen.push(...page.items.map((n) => n.body))
      cursor = page.nextCursor
    } while (cursor)

    expect(seen.toSorted()).toEqual(['1', '2', '3', '4', '5'])
  })

  it('limit はサーバー側でクランプする', async () => {
    const db = tenant('clamp')
    await db.createNote('x')
    expect((await db.listNotes({ limit: 100_000 })).items).toHaveLength(1)
  })

  it('空の本文は保存しない（戻り値で表す）', async () => {
    expect(await tenant('invalid').createNote('  ')).toEqual({ ok: false, error: 'empty_body' })
  })

  it('公開の HTTP 経路は持たない（テナントは呼び出し側が認証から解決して RPC で渡す）', async () => {
    expect((await SELF.fetch('https://tenant.test/')).status).toBe(404)
  })
})
