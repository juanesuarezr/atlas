// Starts the API and the web app together, moving to free ports when 8000 or 3000 are taken.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'

if (existsSync('.env')) process.loadEnvFile('.env')

const free = (port: number): Promise<number> => new Promise((done) => { const s = createServer(); s.once('error', () => done(free(port + 1))); s.listen(port, '127.0.0.1', () => s.close(() => done(port))) })
const api = await free(Number(process.env.API_PORT ?? 8000)), web = await free(Number(process.env.PORT ?? 3000)), preview = process.argv.includes('--preview')
const env = { ...process.env, API_PORT: String(api) }
const children = [
  spawn(process.execPath, ['--env-file-if-exists=.env', ...(preview ? [] : ['--watch']), 'src/server/main.ts'], { stdio: 'inherit', env }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...(preview ? ['preview', '--bypass-lock'] : []), '--port', String(web), '--strictPort'], { stdio: 'inherit', env }),
]
const stop = () => { for (const c of children) c.kill(); process.exit() }
for (const c of children) c.on('exit', stop)
process.on('SIGINT', stop); process.on('SIGTERM', stop)
