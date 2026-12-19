import { describe, expect, it, vi } from 'vite-plus/test'

import { fetchVerificationAccountIds, type VerificationClient } from './verification'

const client = (result: { data: unknown; error: { message: string } | null }) => {
  const rpc = vi.fn().mockResolvedValue(result)
  return { rpc } satisfies VerificationClient
}

describe('fetchVerificationAccountIds', () => {
  it('検証フラグの付いた自分の財布の ID を返す', async () => {
    const supabase = client({ data: ['user-1'], error: null })
    await expect(fetchVerificationAccountIds(supabase)).resolves.toEqual(new Set(['user-1']))
    expect(supabase.rpc).toHaveBeenCalledWith('my_verification_accounts')
  })

  it('付いていなければ空', async () => {
    await expect(fetchVerificationAccountIds(client({ data: [], error: null }))).resolves.toEqual(
      new Set()
    )
  })

  it('読めなかったことを「フラグなし」に見せない（画面が本番と表示してしまう）', async () => {
    await expect(
      fetchVerificationAccountIds(client({ data: null, error: { message: 'boom' } }))
    ).rejects.toThrow('boom')
    await expect(
      fetchVerificationAccountIds(client({ data: [1, 2], error: null }))
    ).rejects.toThrow()
    await expect(fetchVerificationAccountIds(client({ data: null, error: null }))).rejects.toThrow()
  })
})
