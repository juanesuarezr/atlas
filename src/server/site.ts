// A copy that strangers can open. Setting ATLAS_PUBLIC_URL (https://atlas.example) turns it on: owner controls disappear, and every visitor gets a limit of their own.
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'

export const publicSite = (env = process.env): URL | null => (env.ATLAS_PUBLIC_URL ? new URL(env.ATLAS_PUBLIC_URL) : null)
/** Questions the whole site may ask the AI in a day. None until the owner chooses a number, because the owner pays. */
export const aiDaily = (env = process.env) => Math.max(0, Math.floor(Number(env.ATLAS_AI_DAILY)) || 0)

/** Counts per key in a fixed window. False means over the limit. */
// shortcut: kept in memory, so it starts over on restart and each server counts alone. Move to a shared store when the site runs on more than one.
export function limiter(max: number, windowMs: number) {
  const seen = new Map<string, { n: number; until: number }>()
  let sweep = 0
  return (key: string, now = Date.now()): boolean => {
    if (now >= sweep) { sweep = now + windowMs; for (const [k, v] of seen) if (v.until <= now) seen.delete(k) }
    const hit = seen.get(key)
    if (!hit || hit.until <= now) { seen.set(key, { n: 1, until: now + windowMs }); return max > 0 }
    return ++hit.n <= max
  }
}

/** The address the nearest proxy saw: the last one in the list, because a visitor can write the earlier ones. The server listens only on this computer, so a public site always has that proxy. An IPv6 home owns a whole /64, so that counts as one. */
export function visitor(c: Context): string {
  return household(c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || socket(c))
}
export const household = (from: string) => from.includes(':') && !from.includes('.') ? from.split(':').slice(0, 4).join(':') : from
const socket = (c: Context) => { try { return getConnInfo(c).remote.address ?? 'unknown' } catch { return 'unknown' } }
