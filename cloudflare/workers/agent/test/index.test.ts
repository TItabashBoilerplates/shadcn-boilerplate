import { getAgentByName } from 'agents'
import { env, SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vite-plus/test'

import type { Counter } from '../src/index.ts'

// 自 Worker 内のクラスを名前（'agent'）で参照する binding は、生成型でクラスまで推論されない。
// 実体は cloudflare.config.ts の exports.Counter なので、テストではクラス型を明示して RPC の型を得る。
const counters = env.Counter as DurableObjectNamespace<Counter>

describe('Counter agent（Durable Object + SQLite に状態を持つ）', () => {
  it('インスタンス名ごとに独立した状態を持ち、永続化される', async () => {
    const a = await getAgentByName(counters, 'user-a')
    const b = await getAgentByName(counters, 'user-b')

    expect(await a.increment()).toBe(1)
    expect(await a.increment()).toBe(2)
    expect(await b.increment()).toBe(1)

    const again = await getAgentByName(counters, 'user-a')
    expect(await again.current()).toBe(2)
  })

  it('0 未満には下がらない（0 で止まる）', async () => {
    const agent = await getAgentByName(counters, 'user-c')
    expect(await agent.increment()).toBe(1)
    expect(await agent.decrement()).toBe(0)
    expect(await agent.decrement()).toBe(0)
    expect(await agent.current()).toBe(0)
  })

  it('/agents/... 以外は 404', async () => {
    expect((await SELF.fetch('https://agent.test/unknown')).status).toBe(404)
  })
})
