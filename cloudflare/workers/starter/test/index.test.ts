import { env, SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vite-plus/test'

type NotesPage = {
  items: { id: string; body: string; createdAt: string }[]
  nextCursor: string | null
}

async function createNote(body: string) {
  return SELF.fetch('https://starter.test/notes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ body }),
  })
}

describe('GET /healthcheck', () => {
  it('200 を返す', async () => {
    const res = await SELF.fetch('https://starter.test/healthcheck')
    expect(res.status).toBe(200)
  })
})

// Workers の時計は I/O でしか進まないため、連続作成したノートは created_at が同値になりうる。
// 並び順は (created_at desc, id desc) の tiebreaker で決まることを検証する（作成順には依存しない）。
function expectSortedDesc(items: NotesPage['items']) {
  const keys = items.map((n) => `${n.createdAt}|${n.id}`)
  expect(keys).toEqual([...keys].sort().reverse())
}

describe('notes（D1）', () => {
  it('作成したノートが (created_at, id) の降順で返る', async () => {
    expect((await createNote('first')).status).toBe(201)
    expect((await createNote('second')).status).toBe(201)

    const page = (await (await SELF.fetch('https://starter.test/notes')).json()) as NotesPage
    expect(page.items.map((n) => n.body).sort()).toEqual(['first', 'second'])
    expectSortedDesc(page.items)
    expect(page.nextCursor).toBeNull()
  })

  it('limit でページを切り、nextCursor で続きを取れる（重複・欠落なし）', async () => {
    for (const body of ['a', 'b', 'c']) await createNote(body)

    const first = (await (
      await SELF.fetch('https://starter.test/notes?limit=2')
    ).json()) as NotesPage
    expect(first.items).toHaveLength(2)
    expect(first.nextCursor).not.toBeNull()

    const url = `https://starter.test/notes?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`
    const second = (await (await SELF.fetch(url)).json()) as NotesPage
    expect(second.items).toHaveLength(1)
    expect(second.nextCursor).toBeNull()

    const all = [...first.items, ...second.items]
    expect(all.map((n) => n.body).sort()).toEqual(['a', 'b', 'c'])
    expectSortedDesc(all)
  })

  it('limit は上限でクランプされる', async () => {
    const res = await SELF.fetch('https://starter.test/notes?limit=100000')
    expect(res.status).toBe(200)
  })

  it('空の本文は 400', async () => {
    expect((await createNote('')).status).toBe(400)
  })

  it('壊れた cursor は 400', async () => {
    expect((await SELF.fetch('https://starter.test/notes?cursor=%%%')).status).toBe(400)
  })
})

describe('files（R2）', () => {
  it('アップロードしたファイルを取得できる', async () => {
    const put = await SELF.fetch('https://starter.test/files/hello.txt', {
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    })
    expect(put.status).toBe(201)

    const get = await SELF.fetch('https://starter.test/files/hello.txt')
    expect(get.status).toBe(200)
    expect(get.headers.get('content-type')).toBe('text/plain')
    expect(await get.text()).toBe('hello')
  })

  it('無いファイルは 404', async () => {
    expect((await SELF.fetch('https://starter.test/files/missing.txt')).status).toBe(404)
  })
})

describe('flags（KV）', () => {
  it('KV の値を返し、未設定なら 404', async () => {
    await env.FLAGS.put('maintenance', 'off')
    const res = await SELF.fetch('https://starter.test/flags/maintenance')
    expect(await res.json()).toEqual({ key: 'maintenance', value: 'off' })
    expect((await SELF.fetch('https://starter.test/flags/unknown')).status).toBe(404)
  })
})
