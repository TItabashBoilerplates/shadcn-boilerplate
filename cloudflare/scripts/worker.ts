// Cloudflare Workers の運用コマンド（devenv の dev-cloudflare / deploy-cloudflare 等が呼ぶ）。
// Node 24 の型除去でそのまま実行する: node cloudflare/scripts/worker.ts <command> <worker>
//
// cf CLI だけでは埋まらない 1 点を補う: `cf d1 migrations apply` は D1 の id しか受け付けず、
// `cf deploy` が自動作成した D1 の id は config に書き戻されない。そこで D1 は「名前」で管理し、
// 名前 → id の解決（デプロイ先は無ければ作成）をここで行う。名前とローカル用 id の正本は
// 各 Worker の package.json の "cloudflare.d1"。
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { DEPLOY_MODES, type DeployMode, isDeployMode, resourceName } from './deploy-target.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const WORKERS_DIR = path.join(ROOT, 'workers')
const CF_BIN = path.join(ROOT, 'node_modules', '.bin', 'cf')
// dry-run 用のダミー id（デプロイ先の D1 に触れずに build / deploy --dry-run を通す）
const DRY_RUN_D1_ID = '00000000-0000-4000-8000-000000000000'

type D1Config = { name: string; localId: string }
type Worker = { name: string; dir: string; d1?: D1Config }
type D1Database = { uuid: string; name: string }

/** cf の出力から JSON 部分を取り出す（非 TTY では `result_info: ...` 行が前に付く）。 */
export function parseCfJson(output: string): unknown {
  const start = output.search(/^[[{]/m)
  if (start === -1) throw new Error(`cf の出力に JSON がありません:\n${output}`)
  return JSON.parse(output.slice(start))
}

/** `cf d1 list --name` は部分一致検索なので、完全一致で 1 件に絞る。 */
export function findDatabaseId(databases: D1Database[], name: string): string | undefined {
  const matches = databases.filter((db) => db.name === name)
  if (matches.length > 1) throw new Error(`同名の D1 が複数あります: ${name}`)
  return matches[0]?.uuid
}

/** `--mode <mode>` を読む。デプロイ先は必ず明示させる（省略で production に出す事故を作らない）。 */
export function parseDeployMode(args: string[]): DeployMode {
  const index = args.indexOf('--mode')
  const mode = index === -1 ? undefined : args[index + 1]
  if (mode === undefined) throw new Error(`--mode を指定する（${DEPLOY_MODES.join(' / ')}）`)
  if (!isDeployMode(mode)) {
    throw new Error(`--mode はデプロイ先（${DEPLOY_MODES.join(' / ')}）のどれか: ${mode}`)
  }
  return mode
}

export function listWorkers(): string[] {
  return readdirSync(WORKERS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

export function resolveWorker(name: string): Worker {
  const dir = path.join(WORKERS_DIR, name)
  if (!existsSync(path.join(dir, 'cloudflare.config.ts'))) {
    throw new Error(`Worker が見つかりません: ${name}（利用可能: ${listWorkers().join(', ')}）`)
  }
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
  return { name, dir, d1: pkg.cloudflare?.d1 }
}

function cf(worker: Worker, args: string[], env: NodeJS.ProcessEnv = {}): string {
  const result = spawnSync(CF_BIN, args, {
    cwd: worker.dir,
    env: { ...process.env, CF_SEND_TELEMETRY: 'false', ...env },
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
  })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.status !== 0) {
    throw new Error(`cf ${args.join(' ')} が失敗しました（exit ${result.status}）`)
  }
  return result.stdout
}

function cfInteractive(worker: Worker, args: string[]): never {
  const result = spawnSync(CF_BIN, args, {
    cwd: worker.dir,
    env: { ...process.env, CF_SEND_TELEMETRY: 'false' },
    stdio: 'inherit',
  })
  process.exit(result.status ?? 1)
}

/** デプロイ先の D1 を名前（mode 付き）で探し、無ければ作成して id を返す。 */
function ensureRemoteDatabase(worker: Worker, d1: D1Config, mode: DeployMode): string {
  const name = resourceName(d1.name, mode)
  const listed = parseCfJson(cf(worker, ['d1', 'list', '--name', name, '--quiet']))
  const existing = findDatabaseId(listed as D1Database[], name)
  if (existing) return existing
  console.error(`D1 "${name}" が無いので作成します`)
  const created = parseCfJson(cf(worker, ['d1', 'create', '--name', name, '--quiet']))
  return (created as D1Database).uuid
}

function migrate(worker: Worker, target: 'local' | DeployMode): string | undefined {
  if (!worker.d1) return undefined
  if (!existsSync(path.join(worker.dir, 'migrations'))) return undefined
  if (target === 'local') {
    cf(worker, ['d1', 'migrations', 'apply', worker.d1.localId, '--local'])
    return worker.d1.localId
  }
  const id = ensureRemoteDatabase(worker, worker.d1, target)
  cf(worker, ['d1', 'migrations', 'apply', id])
  return id
}

function deploy(worker: Worker, mode: DeployMode, dryRun: boolean): void {
  // スキーマを先に進めてからコードを出す（新しいコードが無いテーブルを叩く時間を作らない）。
  // マイグレーションは追加のみ（後方互換）で書くこと。古いコードが動いている間にも適用されるため。
  const d1Id = worker.d1 ? (dryRun ? DRY_RUN_D1_ID : migrate(worker, mode)) : undefined
  const env = d1Id ? { D1_DATABASE_ID: d1Id } : {}
  cf(worker, ['build', '--mode', mode], env)
  cf(worker, ['deploy', '--prebuilt', '--mode', mode, ...(dryRun ? ['--dry-run'] : [])], env)
}

const USAGE = `usage: node cloudflare/scripts/worker.ts <command> <worker> [args]
  dev <worker> [cf dev args]   ローカル D1 にマイグレーションを当ててから cf dev
  migrate <worker> --local | --mode <production|staging|dev>
  deploy <worker> --mode <production|staging|dev> [--dry-run]
                               D1 を名前で解決（無ければ作成）→ migrate → build → deploy
  list                         Worker の一覧`

function main(argv: string[]): void {
  const [command, name, ...rest] = argv
  if (command === 'list') {
    console.log(listWorkers().join('\n'))
    return
  }
  if (!command || !name) throw new Error(USAGE)
  const worker = resolveWorker(name)
  switch (command) {
    case 'dev':
      migrate(worker, 'local')
      cfInteractive(worker, ['dev', ...rest])
      break
    case 'migrate':
      migrate(worker, rest.includes('--local') ? 'local' : parseDeployMode(rest))
      break
    case 'deploy':
      deploy(worker, parseDeployMode(rest), rest.includes('--dry-run'))
      break
    default:
      throw new Error(USAGE)
  }
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2))
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
