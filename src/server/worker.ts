// The same API on Cloudflare. The files of the site are served by Cloudflare itself, only /api/ gets here.
import { createApp } from './app.ts'
import { household } from './site.ts'

type Env = { LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> } }
let app: ReturnType<typeof createApp> | undefined

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!process.env.ATLAS_PUBLIC_URL) return Response.json({ error: 'not-configured' }, { status: 503 })
    // Cloudflare writes this header itself, so a visitor cannot choose it
    const from = request.headers.get('cf-connecting-ip') ?? 'unknown', headers = new Headers(request.headers); headers.set('x-forwarded-for', from)
    // Many copies of this program run at once and each has its own counters, so the one that counts is Cloudflare's
    if (!(await env.LIMIT.limit({ key: household(from) })).success) return Response.json({ error: 'rate-limit', message: 'Too many requests. Wait a minute and try again.' }, { status: 429 })
    // No AI on the public site: the owner pays for it, and the daily limit would need a counter shared by every copy
    return (app ??= createApp({ model: () => null })).fetch(new Request(request, { headers }))
  },
}
