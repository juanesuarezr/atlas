import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { dedupe, demoFlights, expired, rank, type FlightProvider } from '../../src/domain/providers.ts'
import { clearCache, recent } from '../../src/server/net.ts'
import { duffel, minor, normalize } from '../../src/server/duffel.ts'
import { decodePolyline, forecast, matrix, rates as liveRates, route } from '../../src/server/open.ts'
import { registry, searchFlights } from '../../src/server/registry.ts'

const Q = { slices: [{ from: 'BOG', to: 'HND', date: '2027-03-12' }, { from: 'KIX', to: 'BOG', date: '2027-03-26' }], adults: 1, children: 0, cabin: 'economy' as const }
const segment = (from: string, fz: string, to: string, tz: string, departing_at: string, arriving_at: string) => ({ origin: { iata_code: from, time_zone: fz }, destination: { iata_code: to, time_zone: tz }, departing_at, arriving_at, marketing_carrier: { name: 'Duffel Airways', iata_code: 'ZZ' }, marketing_carrier_flight_number: '12', passengers: [{ baggages: [{ type: 'checked', quantity: 1 }] }] })
const offer = (o: object = {}) => ({ id: 'off_1', total_amount: '1204.50', total_currency: 'EUR', expires_at: new Date(Date.now() + 9e5).toISOString(), live_mode: true, slices: [{ segments: [segment('BOG', 'America/Bogota', 'HND', 'Asia/Tokyo', '2027-03-12T08:00:00', '2027-03-13T14:00:00')] }], conditions: { refund_before_departure: { allowed: true } }, ...o })
const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch
const kind = (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.kind)

beforeEach(() => { clearCache(); vi.stubEnv('NODE_ENV', 'test') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers() })

describe('Duffel adapter', () => {
  test('normalizes money, time zones, bags and conditions', () => {
    const o = normalize(offer(), 'economy')!
    expect(o.price).toEqual({ amount: 120450, currency: 'EUR' })
    expect(o.slices[0].minutes).toBe(16 * 60) // 08:00 in Bogotá to 14:00 the next day in Tokyo
    expect(o).toMatchObject({ bags: 1, refundable: true, source: { dataType: 'live', provider: 'Duffel' } })
  })
  test('sandbox answers are never shown as live', () => expect(normalize(offer({ live_mode: false }), 'economy')!.source).toMatchObject({ dataType: 'demo', provider: 'Duffel sandbox' }))
  test('missing metadata stays unknown instead of being guessed', () => {
    const raw = offer({ conditions: null }); (raw.slices[0].segments[0] as { passengers?: unknown }).passengers = undefined
    expect(normalize(raw, 'economy')).toMatchObject({ bags: null, refundable: null })
  })
  test('incomplete or impossible offers are dropped', () => {
    expect(normalize({ id: 'off_x' }, 'economy')).toBeNull()
    expect(normalize(offer({ total_amount: 'free' }), 'economy')).toBeNull()
    expect(normalize(offer({ slices: [{ segments: [segment('BOG', 'America/Bogota', 'HND', 'Asia/Tokyo', '2027-03-12T08:00:00', '2027-03-12T08:00:00')] }] }), 'economy')).toBeNull()
  })
  test('amounts keep the minor units of each currency', () => { expect(minor('1204.5', 'EUR')).toBe(120450); expect(minor('98000', 'JPY')).toBe(98000); expect(minor('1.2345', 'KWD')).toBe(1235); expect(minor('0.1', 'USD')).toBe(10) })
  test('failures are told apart', async () => {
    expect(await kind(duffel('x', answer({}, 401)).search(Q))).toBe('auth')
    expect(await kind(duffel('x', answer({}, 429)).search(Q))).toBe('rate-limit')
    expect(await kind(duffel('x', answer({}, 503)).search(Q))).toBe('unavailable')
    expect(await kind(duffel('x', answer('<html>')).search(Q))).toBe('bad-response')
    expect(await kind(duffel('x', answer({ data: {} })).search(Q))).toBe('bad-response')
    expect(await kind(duffel('x', vi.fn(async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) }) as unknown as typeof fetch).search(Q))).toBe('timeout')
  })
  test('good offers survive bad neighbours, cheapest first, and the token never reaches the log', async () => {
    const list = await duffel('secret-token', answer({ data: { offers: [offer(), { id: 'broken' }, offer({ id: 'off_2', total_amount: '900' })] } })).search(Q)
    expect(list.map((o) => o.id)).toEqual(['off_2', 'off_1'])
    expect(JSON.stringify(recent())).not.toContain('secret-token')
  })
  test('refreshing refuses ids that are not offers', async () => { const f = answer({}); expect(await duffel('x', f).refreshOffer({ ...demoFlights(Q)[0], id: '../orders' }, Q)).toBeNull(); expect(f).not.toHaveBeenCalled() })
})

describe('search coordinator', () => {
  const fake = (name: string, search: FlightProvider['search']): FlightProvider => ({ name, capabilities: () => ({ oneWay: true, roundTrip: true, multiCity: true, maxSlices: 6, booking: false }), search, refreshOffer: async () => null })
  test('a failing and a slow provider never hide the others', async () => {
    const r = await searchFlights(Q, [fake('down', async () => { throw new Error('x') }), fake('slow', () => new Promise(() => {})), fake('good', async (q) => demoFlights(q))], undefined, 40)
    expect(r.offers.length).toBeGreaterThan(2)
    expect(r.reports).toMatchObject([{ provider: 'down', ok: false, error: 'unavailable' }, { provider: 'slow', ok: false, error: 'timeout' }, { provider: 'good', ok: true }])
  })
  test('identical flights collapse to the cheapest; different fare conditions do not', () => {
    const [a] = demoFlights(Q), cheaper = { ...a, id: 'b', price: { ...a.price, amount: a.price.amount - 100 } }, flexible = { ...a, id: 'c', refundable: true }
    expect(dedupe([a, cheaper, flexible]).map((o) => o.id)).toEqual(['b', 'c'])
  })
  test('expiry is respected', () => { const [o] = demoFlights(Q); expect(expired({ source: { ...o.source, expiresAt: '2020-01-01T00:00:00Z' } })).toBe(true); expect(expired(o)).toBe(false) })
})

describe('flight estimates', () => {
  test('is repeatable, labelled and physically plausible', () => {
    const a = demoFlights(Q), strip = (l: typeof a) => l.map((o) => ({ ...o, source: 0 }))
    expect(strip(a)).toEqual(strip(demoFlights(Q)))
    for (const o of a) {
      expect(o.source.dataType).toBe('estimated'); expect(new Set(o.slices.flatMap((s) => s.segments.map((g) => g.carrier)))).toEqual(new Set(['Estimated flight'])); expect(o.selfTransfer).toBe(false); expect(o.bookingUrl).toBeUndefined()
      for (const s of o.slices) { expect(s.minutes).toBe((Date.parse(s.segments.at(-1)!.arrive) - Date.parse(s.segments[0].depart)) / 6e4); s.segments.slice(1).forEach((g, i) => { expect(g.from).toBe(s.segments[i].to); expect(Date.parse(g.depart) - Date.parse(s.segments[i].arrive)).toBeGreaterThanOrEqual(75 * 6e4) }) }
    }
  })
  test('one way, children and multi-city searches work', () => {
    const one = demoFlights({ ...Q, slices: [Q.slices[0]] }), kids = demoFlights({ ...Q, children: 1 })
    expect(one[0].slices.length).toBe(1); expect(kids[0].price.amount / demoFlights(Q)[0].price.amount).toBeCloseTo(1.75, 2)
    expect(demoFlights({ ...Q, slices: [...Q.slices, { from: 'BOG', to: 'LIM', date: '2027-04-02' }] })[0].slices.length).toBe(3)
    expect(demoFlights({ ...Q, slices: [{ from: 'BOG', to: 'BOG', date: '2027-04-02' }] })).toEqual([])
  })
  test('each ranking puts its own winner first', () => {
    const l = demoFlights(Q), dur = (o: (typeof l)[number]) => o.slices.reduce((s, x) => s + x.minutes, 0)
    expect(rank(l, 'cheapest', 1)[0].price.amount).toBe(Math.min(...l.map((o) => o.price.amount))); expect(dur(rank(l, 'fastest', 1)[0])).toBe(Math.min(...l.map(dur)))
  })
})

describe('open services', () => {
  test('one request serves simultaneous and later callers', async () => {
    const f = answer({ daily: { time: ['2027-01-01'], temperature_2m_max: [9], temperature_2m_min: [1], precipitation_probability_max: [null], weather_code: [3] } }); vi.stubGlobal('fetch', f)
    const [a, b] = await Promise.all([forecast(1, 2), forecast(1, 2)]); await forecast(1, 2)
    expect(f).toHaveBeenCalledTimes(1); expect(a.days[0]).toEqual({ date: '2027-01-01', hi: 9, lo: 1, rain: null, code: 3 }); expect(b.source.dataType).toBe('live')
  })
  test('a large walking matrix is split into requests the public server accepts, in order', async () => {
    const sizes: number[] = []
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => { const b = JSON.parse(init.body as string) as { sources: { lat: number }[]; targets: unknown[] }; sizes.push(b.sources.length * b.targets.length); return Response.json({ sources_to_targets: b.sources.map((s) => b.targets.map(() => ({ time: s.lat * 60 }))) }) }))
    const r = await matrix({ from: Array.from({ length: 12 }, (_, lat) => ({ lat, lon: 0 })), to: Array.from({ length: 24 }, () => ({ lat: 1, lon: 1 })), mode: 'pedestrian' })
    expect(Math.max(...sizes)).toBeLessThanOrEqual(100); expect(r.minutes.map((x) => x[0])).toEqual(Array.from({ length: 12 }, (_, i) => i)); expect(r.minutes[0].length).toBe(24)
  })
  test('malformed answers are errors, not empty results', async () => {
    vi.stubGlobal('fetch', answer({})); expect(await kind(forecast(3, 4))).toBe('bad-response'); expect(await kind(liveRates())).toBe('bad-response'); expect(await kind(route({ points: [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }], mode: 'auto', avoidTolls: false, avoidFerries: false, profile: false }))).toBe('bad-response')
  })
  test('polylines decode with six decimals', () => expect(decodePolyline('_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI')[0]).toEqual([-120.2, 38.5]))
})

describe('registry', () => {
  test('without credentials nothing pretends to be connected', () => {
    const r = registry({}); expect(r.find((p) => p.id === 'duffel')!.status).toBe('not-configured'); expect(r.find((p) => p.id === 'ai')!.status).toBe('not-configured')
    for (const id of ['skyscanner', 'amadeus', 'booking', 'expedia', 'hotelbeds']) expect(r.find((p) => p.id === id)!.status).toBe('requires-approval')
  })
  test('secrets are reported by name only', () => expect(JSON.stringify(registry({ DUFFEL_ACCESS_TOKEN: 'duffel_test_abc', ANTHROPIC_API_KEY: 'sk-secret' }))).not.toMatch(/duffel_test_abc|sk-secret/))
})
