import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const proxy = { '/api': { target: `http://127.0.0.1:${process.env.API_PORT ?? 8000}`, changeOrigin: false } }
const csp = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://*.tacdn.com https://dynamic-media-cdn.tripadvisor.com https://upload.wikimedia.org https://thumb.wikimedia.org https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at https://s3.amazonaws.com https://tiles.openfreemap.org; connect-src 'self' https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at https://s3.amazonaws.com https://tiles.openfreemap.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, host: '127.0.0.1', proxy },
  preview: { port: 3000, host: '127.0.0.1', proxy, headers: { 'content-security-policy': csp, 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff' } },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200, rolldownOptions: { input: ['index.html', 'privacy.html'], output: { codeSplitting: { groups: [{ name: 'maplibre', test: /maplibre-gl/ }, { name: 'data', test: /\/data\/.*\.json/ }, { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// }] } } } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
})
