import type { OxfmtConfig } from 'vite-plus/fmt'
import type { OxlintConfig } from 'vite-plus/lint'

import fmtJson from '../../../.oxfmtrc.json' with { type: 'json' }
import lintJson from '../../../.oxlintrc.json' with { type: 'json' }

// format / lint の正本はリポジトリ直下の JSON（scripts/ の検査と各アプリの oxlint.config.mjs も読む）。
// frontend / drizzle / cloudflare の vite.config.ts はここから読む。
// JSON import はリテラル型が string に広がるので型を付け直す（値の検証は Oxfmt / Oxlint が実行時に行う）。
export const fmt = fmtJson as OxfmtConfig
export const lint = lintJson as unknown as OxlintConfig
