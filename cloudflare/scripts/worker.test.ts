import { describe, expect, it } from 'vite-plus/test'

import { findDatabaseId, parseCfJson, parseDeployMode, resolveWorker } from './worker.ts'

describe('parseCfJson', () => {
  it('前置きの行（result_info など）を飛ばして JSON を取り出す', () => {
    expect(parseCfJson('result_info: {"count":1}\n[{"uuid":"a","name":"x"}]\n')).toEqual([
      { uuid: 'a', name: 'x' },
    ])
  })

  it('JSON オブジェクトも取り出せる', () => {
    expect(parseCfJson('{"uuid":"b"}')).toEqual({ uuid: 'b' })
  })

  it('JSON が無ければ例外（黙って空扱いにしない）', () => {
    expect(() => parseCfJson('Error: not authenticated')).toThrow(/JSON/)
  })
})

describe('findDatabaseId', () => {
  const list = [
    { uuid: 'id-1', name: 'starter-db-old' },
    { uuid: 'id-2', name: 'starter-db' },
  ]

  it('名前が完全一致する D1 の id を返す（--name は部分一致検索なので絞り直す）', () => {
    expect(findDatabaseId(list, 'starter-db')).toBe('id-2')
  })

  it('見つからなければ undefined', () => {
    expect(findDatabaseId(list, 'other-db')).toBeUndefined()
  })

  it('同名が複数あれば例外（どちらに流すか決められない）', () => {
    expect(() =>
      findDatabaseId([...list, { uuid: 'id-3', name: 'starter-db' }], 'starter-db')
    ).toThrow(/複数/)
  })
})

describe('resolveWorker', () => {
  it('存在しない Worker 名は利用可能な一覧付きで例外', () => {
    expect(() => resolveWorker('nope')).toThrow(/starter/)
  })

  it('package.json の cloudflare.d1 を読む（D1 を持たない Worker は undefined）', () => {
    expect(resolveWorker('starter').d1?.name).toBe('starter-db')
    expect(resolveWorker('agent').d1).toBeUndefined()
  })
})

describe('parseDeployMode', () => {
  it('--mode <mode> を読む', () => {
    expect(parseDeployMode(['--dry-run', '--mode', 'staging'])).toBe('staging')
  })

  it('--mode が無ければ例外（黙って production に出さない）', () => {
    expect(() => parseDeployMode(['--dry-run'])).toThrow(/--mode/)
  })

  it('デプロイ先でない mode は例外', () => {
    expect(() => parseDeployMode(['--mode', 'development'])).toThrow(/production/)
  })
})
