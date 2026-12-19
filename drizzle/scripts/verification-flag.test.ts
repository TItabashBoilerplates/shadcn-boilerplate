/**
 * `verification-flag` の引数の解釈を固定する。
 *
 * ここを固定する理由: このコマンドは「どの財布の決済を本番から外すか」を決める。
 * 引数の読み違い（理由なしで通る・off のつもりが on になる）は、DB に届くまで誰も気づかない。
 *
 * 実装: `drizzle/scripts/verification-flag.ts`
 */
import { describe, expect, test } from 'bun:test'

import { parseCommand, targetOf } from './verification-flag'

const env = { USER: 'alice' }

describe('parseCommand', () => {
  test('on は検証フラグを付ける', () => {
    expect(parseCommand(['on', 'User@Example.com', '--reason', '決済の通し確認'], env)).toEqual({
      action: 'set',
      enabled: true,
      email: 'user@example.com',
      reason: '決済の通し確認',
      setBy: 'cli:alice',
    })
  })

  test('off は検証フラグを外す', () => {
    expect(parseCommand(['off', 'user@example.com', '--reason', '確認が終わった'], env)).toEqual({
      action: 'set',
      enabled: false,
      email: 'user@example.com',
      reason: '確認が終わった',
      setBy: 'cli:alice',
    })
  })

  test('--by で運営者を明示できる', () => {
    expect(
      parseCommand(['on', 'user@example.com', '--reason', '確認', '--by', 'ops@example.com'], env)
    ).toMatchObject({ setBy: 'ops@example.com' })
  })

  test('list は一覧', () => {
    expect(parseCommand(['list'], env)).toEqual({ action: 'list' })
  })

  test('理由が無い・空なら拒否する', () => {
    expect(() => parseCommand(['on', 'user@example.com'], env)).toThrow('--reason')
    expect(() => parseCommand(['on', 'user@example.com', '--reason', '  '], env)).toThrow(
      '--reason'
    )
    expect(() => parseCommand(['on', 'user@example.com', '--reason'], env)).toThrow('--reason')
  })

  test('メールアドレスが無い・形が違えば拒否する', () => {
    expect(() => parseCommand(['on', '--reason', '確認'], env)).toThrow('email')
    expect(() => parseCommand(['on', 'not-an-email', '--reason', '確認'], env)).toThrow('email')
  })

  test('運営者が分からなければ拒否する（誰が付けたか残らない行を作らない）', () => {
    expect(() => parseCommand(['on', 'user@example.com', '--reason', '確認'], {})).toThrow('--by')
  })

  test('知らない操作・余計な引数は拒否する（推測で実行しない）', () => {
    expect(() => parseCommand([], env)).toThrow('Usage')
    expect(() => parseCommand(['enable', 'user@example.com', '--reason', '確認'], env)).toThrow(
      'Usage'
    )
    expect(() =>
      parseCommand(['on', 'a@example.com', 'b@example.com', '--reason', '確認'], env)
    ).toThrow('Usage')
    expect(() => parseCommand(['list', 'extra'], env)).toThrow('Usage')
    expect(() => parseCommand(['on', 'a@example.com', '--reason', '確認', '--force'], env)).toThrow(
      'Usage'
    )
  })
})

describe('targetOf', () => {
  test('接続先は host:port と DB 名だけを出す（パスワードを出さない）', () => {
    expect(targetOf('postgresql://postgres:s3cr3t@127.0.0.1:54322/postgres')).toBe(
      '127.0.0.1:54322/postgres'
    )
    expect(
      targetOf(
        'postgresql://postgres.ref:s3cr3t@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres'
      )
    ).toBe('aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres')
  })
})
