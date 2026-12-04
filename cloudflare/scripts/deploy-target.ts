// デプロイ先（mode）と Cloudflare 上のリソース名の対応。各 Worker の cloudflare.config.ts と worker.ts が共有する。
//
// cf 公式の環境の分け方（Wrangler の env.<NAME> → cf の --mode）に合わせる:
//   1 つのアカウントに、mode ごとに別の Worker / D1 / R2 を置く。production は素の名前、それ以外は -<mode>。
//   https://developers.cloudflare.com/cf/wrangler/reference/#environments-to-modes
// GitHub Environment（production / staging / dev）と同じ名前を mode に使う。
// cf dev は mode "development"、テストは "test" になる。どちらもローカルなのでデプロイ先ではない。

export const DEPLOY_MODES = ['production', 'staging', 'dev'] as const
export type DeployMode = (typeof DEPLOY_MODES)[number]

export function isDeployMode(mode: string | undefined): mode is DeployMode {
  return (DEPLOY_MODES as readonly (string | undefined)[]).includes(mode)
}

export function resourceName(base: string, mode: string | undefined): string {
  return isDeployMode(mode) && mode !== 'production' ? `${base}-${mode}` : base
}

/**
 * D1 は名前で管理する（名前とローカル用 id の正本は各 Worker の package.json の "cloudflare.d1"）。
 * `cf d1 migrations apply` は id しか受け付けないので、デプロイ先の id は worker.ts が名前で解決
 * （無ければ作成）して D1_DATABASE_ID で渡す。
 */
export function d1Binding(
  d1: { name: string; localId: string },
  mode: string | undefined
): { name: string; id: string } {
  if (!isDeployMode(mode)) return { name: d1.name, id: d1.localId }
  const id = process.env.D1_DATABASE_ID
  if (!id) throw new Error('D1_DATABASE_ID が未設定。デプロイは deploy-cloudflare 経由で行う')
  return { name: resourceName(d1.name, mode), id }
}
