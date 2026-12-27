import { serve } from '@hono/node-server'
import { createApp } from './app.ts'

const port = Number(process.env.API_PORT ?? 8000)
serve({ fetch: createApp().fetch, port, hostname: '127.0.0.1' }, () => console.log(`ATLAS API on http://localhost:${port}`))
