import { appConfig } from '../../tooling/eslint/oxlint.js'

// Vite+ の `vp lint -c` は vite.config と同じ形（`lint` フィールド）を読む
const config = {
  lint: appConfig(
    {
      'react/require-render-return': 'off',
    },
    [],
    'desktop'
  ),
}

export default config
