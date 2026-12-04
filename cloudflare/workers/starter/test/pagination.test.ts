import { describe, expect, it } from 'vite-plus/test'

import {
  clampLimit,
  DEFAULT_PAGE_SIZE,
  decodeCursor,
  encodeCursor,
  InvalidCursorError,
  MAX_PAGE_SIZE,
} from '../src/pagination.ts'

describe('clampLimit', () => {
  it.each([
    [undefined, DEFAULT_PAGE_SIZE],
    ['abc', DEFAULT_PAGE_SIZE],
    ['0', DEFAULT_PAGE_SIZE],
    ['5', 5],
    ['100000', MAX_PAGE_SIZE],
  ])('%s → %d', (raw, expected) => {
    expect(clampLimit(raw)).toBe(expected)
  })
})

describe('cursor', () => {
  it('encode → decode で元に戻る', () => {
    const cursor = { createdAt: '2026-12-04T00:00:00.000Z', id: 'note-1' }
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor)
  })

  it.each(['%%%', btoa('{}'), btoa('[1,2]')])('不正な cursor %s は InvalidCursorError', (raw) => {
    expect(() => decodeCursor(raw)).toThrow(InvalidCursorError)
  })
})
