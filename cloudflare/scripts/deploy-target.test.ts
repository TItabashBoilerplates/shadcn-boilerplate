import { afterEach, describe, expect, it, vi } from 'vite-plus/test'

import { d1Binding, isDeployMode, resourceName } from './deploy-target.ts'

const d1 = { name: 'starter-db', localId: 'local-id' }

describe('isDeployMode', () => {
  it.each(['production', 'staging', 'dev'])('%s はデプロイ先の mode', (mode) => {
    expect(isDeployMode(mode)).toBe(true)
  })

  it.each([undefined, 'development', 'test'])('%s はローカル（cf dev / テスト）', (mode) => {
    expect(isDeployMode(mode)).toBe(false)
  })
})

describe('resourceName（cf の environments → modes と同じ命名）', () => {
  it('production は素の名前', () => {
    expect(resourceName('starter', 'production')).toBe('starter')
  })

  it('それ以外のデプロイ先は -<mode> を付ける（同じアカウントで本番と衝突させない）', () => {
    expect(resourceName('starter', 'staging')).toBe('starter-staging')
    expect(resourceName('starter-db', 'dev')).toBe('starter-db-dev')
  })

  it('ローカルは素の名前（ローカルの状態は名前に依存しない）', () => {
    expect(resourceName('starter', 'development')).toBe('starter')
    expect(resourceName('starter', undefined)).toBe('starter')
  })
})

describe('d1Binding', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('ローカルは package.json のローカル用 id', () => {
    expect(d1Binding(d1, 'development')).toEqual({ name: 'starter-db', id: 'local-id' })
  })

  it('デプロイ先は D1_DATABASE_ID と mode 付きの名前', () => {
    vi.stubEnv('D1_DATABASE_ID', 'remote-id')
    expect(d1Binding(d1, 'staging')).toEqual({ name: 'starter-db-staging', id: 'remote-id' })
  })

  it('デプロイ先で D1_DATABASE_ID が無ければ例外（ローカル id を本番に配らない）', () => {
    vi.stubEnv('D1_DATABASE_ID', '')
    expect(() => d1Binding(d1, 'production')).toThrow(/D1_DATABASE_ID/)
  })
})
