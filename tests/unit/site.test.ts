import { afterEach, describe, expect, test, vi } from 'vitest'
import { MockLanguageModelV4 } from 'ai/test'
import { deflateRawSync } from 'node:zlib'
import { createTrip, parseRequest } from '../../src/domain/planner.ts'
import { forSharing, fromLink, toLink } from '../../src/domain/share.ts'
import { bundledRates } from '../../src/domain/world.ts'
import { createApp } from '../../src/server/app.ts'
import { aiStatus, localAI, model } from '../../src/server/model.ts'
import { realPrices } from '../../src/server/real.ts'
import { limiter } from '../../src/server/site.ts'
import worker from '../../src/server/worker.ts'

const URL_ = 'https://atlas.example', env = { ATLAS_PUBLIC_URL: URL_ }
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('a site strangers can open', () => {
  const site = (extra: Record<string, string> = {}, options?: Parameters<typeof createApp>[0]) => { for (const [k, v] of Object.entries({ ...env, ...extra })) vi.stubEnv(k, v); return createApp(options) }
  const call = (app: ReturnType<typeof createApp>, path: string, from = '203.0.113.5', body?: unknown, headers: Record<string, string> = {}) => app.request(`${URL_}/api/${path}`, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers: { host: 'atlas.example', origin: URL_, 'x-forwarded-for': from, 'content-type': 'application/json', ...headers } })
  test('only its own address may call it', async () => {
    const app = site()
    expect((await call(app, 'status')).status).toBe(200)
    for (const headers of [{ host: 'localhost:8000' }, { host: 'evil.example' }, { origin: 'https://evil.example' }, { origin: 'http://atlas.example' }] as Record<string, string>[]) expect((await call(app, 'status', undefined, undefined, headers)).status).toBe(403)
  })
  test('the owner\'s controls do not exist and the status says nothing about the owner', async () => {
    const app = site({ DUFFEL_ACCESS_TOKEN: 'duffel_test_x', ANTHROPIC_API_KEY: 'sk-ant-api-x', ATLAS_AI_PROVIDER: 'anthropic' })
    expect((await call(app, 'ai')).status).toBe(404); expect((await call(app, 'ai', undefined, { use: 'none' })).status).toBe(404); expect((await call(app, 'mcp/x', undefined, {})).status).toBe(404)
    const s = await (await call(app, 'status')).json()
    expect(s).toMatchObject({ public: true, providers: [], requests: [], ai: { ready: false, detail: '' } })
  })
  test('each visitor has a limit, and a made-up address in front does not avoid it', async () => {
    const app = site(); let last = 0
    for (let i = 0; i < 121; i++) last = (await call(app, 'status', `10.0.0.${i}, 203.0.113.5`)).status
    expect(last).toBe(429); expect((await call(app, 'status', '203.0.113.6')).status).toBe(200)
    for (let i = 0; i < 121; i++) last = (await call(app, 'status', `2001:db8:1:2:${i}::1`)).status
    expect(last).toBe(429)
  })
  test('the AI stops at the limit of the visitor and of the day', async () => {
    const body = { message: 'hi', history: [], trip: null, saved: [], view: 'plan', language: 'en' }, ask = vi.fn(async () => { throw new Error('no') }), options = { model: () => new MockLanguageModelV4({ doGenerate: ask }) }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const codes = async (app: ReturnType<typeof createApp>, who: (i: number) => string, n: number) => { const out: number[] = []; for (let i = 0; i < n; i++) { const r = await call(app, 'agent', who(i), body); out.push(r.status); await r.text() } return out }
    expect(await codes(site({ ATLAS_AI_DAILY: '2' }, options), (i) => `203.0.113.${i}`, 3)).toEqual([200, 200, 429])
    expect((await codes(site({ ATLAS_AI_DAILY: '500' }, options), () => '203.0.113.9', 21)).filter((x) => x === 200)).toHaveLength(20)
    const before = ask.mock.calls.length
    expect(await codes(site({ ATLAS_AI_DAILY: '' }, options), () => '203.0.113.9', 1)).toEqual([429]); expect(ask.mock.calls.length).toBe(before)
    expect((await call(site({ ATLAS_AI_DAILY: '5' }, options), 'agent', undefined, { ...body, message: 'x'.repeat(260_000) }, { 'content-length': '260100' })).status).toBe(413)
  }, 30_000)
  test('the owner\'s AI plan and personal-use prices never serve visitors', () => {
    expect(localAI({ ATLAS_AI_PROVIDER: 'claude-code' })).toBe('claude-code'); expect(localAI({ ...env, ATLAS_AI_PROVIDER: 'claude-code', ATLAS_AI_DAILY: '50' })).toBeNull()
    expect(model({ ...env, OPENAI_API_KEY: 'sk-x' })).toBeNull(); expect(aiStatus({ ...env, OPENAI_API_KEY: 'sk-x', ATLAS_AI_DAILY: '50' }).ready).toBe(true)
    expect([realPrices({ ATLAS_REAL_PRICES: 'on' }), realPrices({ ...env, ATLAS_REAL_PRICES: 'on' }), realPrices({ ...env, ATLAS_REAL_PRICES: 'permitted' })]).toEqual([true, false, true])
  })
  test('on Cloudflare the visitor is who Cloudflare says, there is never an AI, and no address means closed', async () => {
    const seen: string[] = [], env_ = (success = true) => ({ LIMIT: { limit: async ({ key }: { key: string }) => { seen.push(key); return { success } } } })
    const ask = (path: string, init: RequestInit = {}) => new Request(`${URL_}/api/${path}`, { ...init, headers: { host: 'atlas.example', 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '2001:db8:1:2:3::4', 'content-type': 'application/json' } })
    vi.stubEnv('ATLAS_PUBLIC_URL', ''); expect((await worker.fetch(ask('status'), env_())).status).toBe(503)
    vi.stubEnv('ATLAS_PUBLIC_URL', URL_); vi.stubEnv('OPENAI_API_KEY', 'sk-x'); vi.stubEnv('ATLAS_AI_DAILY', '')
    expect((await worker.fetch(ask('status'), env_())).status).toBe(200); expect(seen).toEqual(['2001:db8:1:2'])
    expect((await worker.fetch(ask('agent', { method: 'POST', body: '{}' }), env_())).status).toBe(503)
    expect((await worker.fetch(ask('status'), env_(false))).status).toBe(429)
  })
  test('a limit starts over when its time passes', () => {
    const ok = limiter(1, 1000)
    expect([ok('a', 0), ok('a', 999), ok('b', 999), ok('a', 1000)]).toEqual([true, false, true, true])
  })
})

describe('a trip inside a link', () => {
  const base = createTrip(parseRequest('Trip from Bogota to Madrid and Rome for 12 days, 2 people'), bundledRates)
  const [first, ...rest] = base.items
  const trip = { ...base, stepFree: true, rejected: ['x'], paid: ['y'], travelers: base.travelers.map((p) => ({ ...p, name: 'Secret Name' })), expenses: [{ id: 'e', label: 'Secret ring', category: 'other' as const, amount: { amount: 1, currency: 'USD' }, scope: 'shared' as const, every: 'once' as const, paid: true }],
    items: [{ ...first, title: 'Dinner we chose', placeId: undefined, url: 'https://evil.example/', notes: 'Secret note', status: 'confirmed' as const, locked: true }, ...rest], flight: base.flight && { ...base.flight, bookingUrl: 'https://evil.example/', source: { ...base.flight.source, dataType: 'live' as const } } }
  const pack = (x: unknown) => deflateRawSync(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
  test('arrives as a new trip with the same plan', async () => {
    const link = await toLink(trip), got = await fromLink(link)
    expect(link).toMatch(/^[\w-]+$/); expect(link.length).toBeLessThan(4000)
    const plan = (t: typeof base) => t.items.map((i) => [i.title, i.day, i.start, i.minutes, i.cost?.amount, i.lat])
    expect(plan(got)).toEqual(plan(trip as typeof base)); expect(got.stops.map((s) => [s.cityId, s.nights])).toEqual(trip.stops.map((s) => [s.cityId, s.nights])); expect(got.flight?.price).toEqual(trip.flight?.price)
    expect(got.id).not.toBe(trip.id)
  })
  test('carries no names, notes, expenses, needs or outside links', async () => {
    const text = JSON.stringify(await fromLink(await toLink(trip)))
    expect(text).not.toMatch(/Secret|evil|https?:|"live"|confirmed|"stepFree":true,"cabin"/); expect(text).toContain('Dinner we chose')
  })
  test('a link written by hand gets the same cleaning', async () => {
    const text = JSON.stringify(await fromLink(pack(trip)))
    expect(text).not.toMatch(/Secret|evil|"live"/); expect(forSharing(trip).expenses).toEqual([])
  })
  test('damaged, foreign and oversized links are refused', async () => {
    const good = await toLink(trip)
    for (const bad of ['', '%%%', 'abc', good.slice(0, -40), pack('null'), pack('[]'), pack({ ...trip, items: [[0, 0, 600, 60, 'no-such-place']] }), pack({ ...trip, originId: 'nowhere' }), pack('x'.repeat(5_000_000)), 'a'.repeat(60_001)]) await expect(fromLink(bad)).rejects.toThrow('incomplete or damaged')
  })
})
