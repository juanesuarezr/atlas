import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const proxy = { '/api': { target: `http://127.0.0.1:${process.env.API_PORT ?? 8000}`, changeOrigin: false } }
// The same file Cloudflare reads, so the preview behaves like the real site
const headers = Object.fromEntries([...readFileSync('public/_headers', 'utf8').split('\n\n')[0].matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]]))
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, host: '127.0.0.1', proxy },
  preview: { port: 3000, host: '127.0.0.1', proxy, headers },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200, rolldownOptions: { input: ['index.html', 'privacy.html'], output: { codeSplitting: { groups: [{ name: 'maplibre', test: /maplibre-gl/ }, { name: 'catalog', test: /\/data\/(places|restaurants)\.json/ }, { name: 'data', test: /\/data\/.*\.json/ }, { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// }] } } } },
  test: { include: ['tests/unit/**/*.test.ts'], setupFiles: ['src/domain/catalog.ts'], environment: 'node' },
})
