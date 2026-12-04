import { cloudflare } from '@cloudflare/vite-plugin'
import agents from 'agents/vite'
import { defineConfig } from 'vite-plus'

// agents() は @callable() デコレータの変換に必要（無いと構文エラーになる）
export default defineConfig({
  plugins: [cloudflare(), agents()],
})
