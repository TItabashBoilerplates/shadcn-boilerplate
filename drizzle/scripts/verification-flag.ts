#!/usr/bin/env bun
/**
 * 検証モード（検証フラグ）の付け外し。設計: docs/designs/verification-mode.md。
 *
 * 検証フラグの付いたアカウントの決済は sandbox（Stripe のテストモード / ストアの Sandbox 購入）で動く。
 * 付け外しは DB の `public.set_account_verification` だけが行い、このコマンドはそれを呼ぶ。
 * 管理画面を作ったら、同じ関数を service_role で呼べばよい。
 *
 * ## 使い方（devenv の `verification-flag` 経由）
 *
 *   verification-flag on  <email> --reason "<理由>" [--by <運営者>]
 *   verification-flag off <email> --reason "<理由>" [--by <運営者>]
 *   verification-flag list
 *
 * アカウントはメールアドレスで指定する（ID は作り直すと変わるので、設定や環境変数に書かない）。
 *
 * 読む環境変数:
 *   - `POSTGRES_URL` … 接続先（値は出力しない。host:port と DB 名だけ出す）
 *   - `USER`         … `--by` を省略したときの運営者（`cli:<USER>`）
 */
import postgres from 'postgres'

export type Command =
  | { action: 'list' }
  | { action: 'set'; enabled: boolean; email: string; reason: string; setBy: string }

const USAGE = `Usage:
  verification-flag on  <email> --reason "<reason>" [--by <operator>]
  verification-flag off <email> --reason "<reason>" [--by <operator>]
  verification-flag list`

export function parseCommand(argv: string[], env: Record<string, string | undefined>): Command {
  const [action, ...rest] = argv
  if (action === 'list') {
    if (rest.length > 0) throw new Error(USAGE)
    return { action: 'list' }
  }
  if (action !== 'on' && action !== 'off') throw new Error(USAGE)

  const positional: string[] = []
  const options: Record<string, string | undefined> = {}
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === '--reason' || arg === '--by') {
      options[arg] = rest[++i]
    } else if (arg.startsWith('--')) {
      throw new Error(USAGE)
    } else {
      positional.push(arg)
    }
  }
  if (positional.length > 1) throw new Error(USAGE)

  const email = positional[0]?.trim().toLowerCase() ?? ''
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('An account email is required')
  const reason = options['--reason']?.trim() ?? ''
  if (!reason) throw new Error('--reason is required')
  const setBy = options['--by']?.trim() || (env.USER ? `cli:${env.USER}` : '')
  if (!setBy) throw new Error('--by is required (USER is not set)')

  return { action: 'set', enabled: action === 'on', email, reason, setBy }
}

/** 接続先の表示用（host:port と DB 名）。認証情報は含めない。 */
export function targetOf(databaseUrl: string): string {
  const url = new URL(databaseUrl)
  return `${url.host}${url.pathname}`
}

async function run(command: Command, databaseUrl: string): Promise<void> {
  console.log(`Target: ${targetOf(databaseUrl)} (ENV=${Bun.env.ENV ?? 'local'})`)
  // pooler の transaction モードでも動くよう prepared statement を使わない
  const sql = postgres(databaseUrl, { max: 1, prepare: false })
  try {
    if (command.action === 'list') {
      const rows = await sql`
        select u.email, f.account_id, f.set_by, f.reason, f.created_at
        from public.account_flags f
        left join auth.users u on u.id = f.account_id
        where f.flag = 'verification'
        order by f.created_at desc, f.account_id
      `
      if (rows.length === 0) console.log('No account is in verification mode.')
      for (const row of rows) {
        console.log(
          `${row.email ?? '(no email)'}  ${row.account_id}  by ${row.set_by}  at ${row.created_at.toISOString()}  — ${row.reason}`
        )
      }
      return
    }

    const accounts = await sql`select id from auth.users where lower(email) = ${command.email}`
    if (accounts.length !== 1) {
      throw new Error(`Expected exactly one account for ${command.email}, found ${accounts.length}`)
    }
    const [{ changed }] = await sql`
      select public.set_account_verification(
        ${accounts[0].id}, ${command.enabled}, ${command.setBy}, ${command.reason}
      ) as changed
    `
    const state = command.enabled ? 'ON (sandbox)' : 'OFF (deployment default)'
    console.log(
      changed
        ? `Verification mode is now ${state} for ${command.email}`
        : `Verification mode was already ${state} for ${command.email}`
    )
  } finally {
    await sql.end()
  }
}

if (import.meta.main) {
  try {
    const command = parseCommand(Bun.argv.slice(2), Bun.env)
    const databaseUrl = Bun.env.POSTGRES_URL
    if (!databaseUrl) throw new Error('POSTGRES_URL is required')
    await run(command, databaseUrl)
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
