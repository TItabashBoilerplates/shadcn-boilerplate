/** `rpc` だけが要る（supabase-js のクライアントをそのまま渡せる）。 */
export interface VerificationClient {
  rpc(fn: 'my_verification_accounts'): PromiseLike<{
    data: unknown
    error: { message: string } | null
  }>
}

/**
 * 検証モード（検証フラグ）の付いた、ログイン中の本人の財布の ID。
 *
 * 検証フラグの付いた財布の決済は sandbox（テスト）で動く（docs/designs/verification-mode.md）。
 * 画面が「本番」に見えたまま実際は検証モード、になるのを防ぐための表示に使う。
 * 読み取りに失敗したら「フラグなし」と見せず、エラーにする。
 */
export async function fetchVerificationAccountIds(
  client: VerificationClient
): Promise<Set<string>> {
  const { data, error } = await client.rpc('my_verification_accounts')
  if (error) throw new Error(`Could not read the verification flags: ${error.message}`)
  if (!Array.isArray(data) || !data.every((id): id is string => typeof id === 'string')) {
    throw new Error('my_verification_accounts returned an unexpected value')
  }
  return new Set(data)
}
