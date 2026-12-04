// keyset ページング（.claude/rules/list-pagination.md §6）。cursor はクライアントに組み立てさせない不透明な文字列

export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100

export type Cursor = { createdAt: string; id: string }

export class InvalidCursorError extends Error {}

export function clampLimit(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '', 10)
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_PAGE_SIZE
  return Math.min(parsed, MAX_PAGE_SIZE)
}

export function encodeCursor(cursor: Cursor): string {
  return btoa(JSON.stringify([cursor.createdAt, cursor.id]))
}

export function decodeCursor(raw: string): Cursor {
  try {
    const [createdAt, id] = JSON.parse(atob(raw)) as unknown[]
    if (typeof createdAt === 'string' && typeof id === 'string') return { createdAt, id }
  } catch (error: unknown) {
    throw new InvalidCursorError('cursor を解釈できない', { cause: error })
  }
  throw new InvalidCursorError('cursor の形が不正')
}
