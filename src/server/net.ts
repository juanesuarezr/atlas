import { randomUUID } from 'node:crypto'

export type FailureKind = 'auth' | 'rate-limit' | 'timeout' | 'unavailable' | 'bad-response' | 'not-configured'
export class ProviderError extends Error {
  kind: FailureKind
  provider: string
  constructor(provider: string, kind: FailureKind, message: string) { super(message); this.provider = provider; this.kind = kind }
}

export type LogEntry = { id: string; at: string; provider: string; op: string; ms: number; ok: boolean; cached: boolean; error?: string }
const log: LogEntry[] = []
export const recent = () => log.toReversed()
/** Structured log. Only provider, operation and timing: never request bodies, tokens or traveller data. */
export function record(e: Omit<LogEntry, 'at'>): void {
  const entry = { ...e, at: new Date().toISOString() }
  log.push(entry)
  if (log.length > 60) log.shift()
  if (process.env.NODE_ENV !== 'test') console.log(JSON.stringify(entry))
}
export const correlation = () => randomUUID().slice(0, 8)

const cache = new Map<string, { until: number; value: unknown }>()
// Cloudflare forbids waiting for a download that another visitor's request started
const sharing = navigator.userAgent !== 'Cloudflare-Workers'
const pending = new Map<string, Promise<unknown>>()
export const cacheStats = () => ({ entries: cache.size, pending: pending.size })
export const clearCache = () => cache.clear()

type Options = { provider: string; op: string; id?: string; timeoutMs?: number; ttlMs?: number; init?: RequestInit; signal?: AbortSignal; fetcher?: typeof fetch }
/** One place for timeouts, cancellation, error mapping, caching, request deduplication and logging. */
export async function call<T>(url: string, o: Options): Promise<T> {
  const key = o.ttlMs ? url + (o.init?.body ?? '') : ''
  const id = o.id ?? correlation(), t0 = performance.now()
  const hit = key && cache.get(key)
  if (hit && hit.until > Date.now()) { record({ id, provider: o.provider, op: o.op, ms: 0, ok: true, cached: true }); return hit.value as T }
  if (key && pending.has(key)) return pending.get(key) as Promise<T>
  const run = (async () => {
    try {
      const signal = AbortSignal.any([AbortSignal.timeout(o.timeoutMs ?? 12_000), ...(o.signal && !key ? [o.signal] : [])])
      let r: Response
      try { r = await (o.fetcher ?? fetch)(url, { ...o.init, signal, headers: { 'user-agent': `atlas/0.2${process.env.ATLAS_CONTACT ? ` (${process.env.ATLAS_CONTACT})` : ''}`, ...o.init?.headers } }) } catch (e) {
        const timedOut = (e as Error).name === 'TimeoutError'
        throw new ProviderError(o.provider, timedOut ? 'timeout' : 'unavailable', timedOut ? 'The provider took too long' : 'The provider could not be reached')
      }
      if (r.status === 401 || r.status === 403) throw new ProviderError(o.provider, 'auth', 'The provider rejected the credentials')
      if (r.status === 429) throw new ProviderError(o.provider, 'rate-limit', 'The provider rate limit was reached')
      if (!r.ok) throw new ProviderError(o.provider, r.status >= 500 ? 'unavailable' : 'bad-response', `The provider answered ${r.status}`)
      let value: T
      try { value = (await r.json()) as T } catch { throw new ProviderError(o.provider, 'bad-response', 'The provider sent an unreadable answer') }
      if (key) { if (cache.size > 500) cache.delete(cache.keys().next().value!); cache.set(key, { until: Date.now() + o.ttlMs!, value }) }
      record({ id, provider: o.provider, op: o.op, ms: Math.round(performance.now() - t0), ok: true, cached: false })
      return value
    } catch (e) {
      record({ id, provider: o.provider, op: o.op, ms: Math.round(performance.now() - t0), ok: false, cached: false, error: e instanceof ProviderError ? e.kind : 'unexpected' })
      throw e
    } finally { if (key) pending.delete(key) }
  })()
  if (key && sharing) pending.set(key, run)
  return run
}
