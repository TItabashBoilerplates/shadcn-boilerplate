import { Agent, callable, routeAgentRequest } from 'agents'

type CounterState = { count: number }

// 状態を持つ子システムの最小例。インスタンス名（例: userId / tenantId）ごとに Durable Object が 1 つでき、
// state は DO の SQLite に永続化され、接続中のクライアント（useAgent）へ自動で同期される。
// LLM を呼ぶ処理を足すときは ai-usage-metering Skill と .claude/rules/llm-agent-control.md に従う。
export class Counter extends Agent<Cloudflare.Env, CounterState> {
  initialState: CounterState = { count: 0 }

  validateStateChange(nextState: CounterState) {
    if (nextState.count < 0) throw new Error('count は 0 未満にできない')
  }

  @callable()
  current(): number {
    return this.state.count
  }

  @callable()
  increment(): number {
    this.setState({ count: this.state.count + 1 })
    return this.state.count
  }

  // 0 で止める（想定内の入力で RPC を throw させない。validateStateChange は不変条件の最終防衛線）
  @callable()
  decrement(): number {
    if (this.state.count > 0) this.setState({ count: this.state.count - 1 })
    return this.state.count
  }
}

const handler: ExportedHandler<Cloudflare.Env> = {
  // /agents/<agent-name>/<instance-name> を該当 Agent へ振り分ける。
  // 認証が要るなら routeAgentRequest の onBeforeConnect / onBeforeRequest で検証する
  // （親が Supabase なら supabase-child の verifySupabaseToken と同じ方式）
  async fetch(request, env): Promise<Response> {
    return (await routeAgentRequest(request, env)) ?? new Response('Not found', { status: 404 })
  },
}

export default handler
