import { beforeEach, expect, test, vi } from 'vitest'
import { rank, type FlightProvider } from '../../src/domain/providers.ts'
import { departZone } from '../../src/domain/world.ts'
import { clearCache } from '../../src/server/net.ts'
import { kiwi, kiwiOffer, trivagoStay, wholeUnits } from '../../src/server/real.ts'
import { flightProviders, registry, searchFlights } from '../../src/server/registry.ts'

beforeEach(() => { clearCache(); vi.stubEnv('NODE_ENV', 'test') })

// Shapes and times copied from real answers of 27 December 2026
const seg = (from: string, to: string, departureTime: string, arrivalTime: string, minutes: number, carrier = 'DM', flightNumber = 'DM1507') => ({ from, to, departureTime, arrivalTime, durationSeconds: minutes * 60, carrier, carrierName: carrier === 'DM' ? 'Arajet' : 'TAP Portugal', flightNumber })
const viaSantoDomingo = { segments: [seg('BOG', 'SDQ', '2027-02-15T21:05:00', '2027-02-16T00:47:00', 162), seg('SDQ', 'EWR', '2027-02-16T06:10:00', '2027-02-16T09:30:00', 260, 'DM', 'DM2310'), seg('EWR', 'LIS', '2027-02-16T17:40:00', '2027-02-17T05:25:00', 405, 'TP', 'TP202'), seg('LIS', 'MAD', '2027-02-17T09:00:00', '2027-02-17T11:20:00', 80, 'TP', 'TP1012')] }
const direct = (from: string, to: string, day: string) => ({ segments: [from === 'BOG' ? seg(from, to, `${day}T18:00:00`, '2027-02-16T10:00:00', 600, 'AV', 'AV10') : seg(from, to, `${day}T12:00:00`, `${day}T16:30:00`, 630, 'AV', 'AV11')] })
const trip = (outbound: object, price = 514, o: object = {}) => ({ price, bookingUrl: 'https://kiwi.com/u/abc', baggage: { checkedBag: 0 }, outbound, ...o })
const Q = { slices: [{ from: 'BOG', to: 'MAD', date: '2027-02-15' }], adults: 1, children: 0, cabin: 'economy' as const }
const sse = (itineraries: unknown) => `event: message\r\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { isError: false, structuredContent: { itineraries } } })}\r\n\r\n`
const answer = (body: (args: Record<string, unknown>) => string) => vi.fn(async (_: string, init: RequestInit) => new Response(body(JSON.parse(init.body as string).params.arguments), { headers: { 'content-type': 'text/event-stream' } })) as unknown as typeof fetch

test('a real itinerary keeps the right times, even through an airport whose zone ATLAS does not know', () => {
  const o = kiwiOffer(trip(viaSantoDomingo), Q)!
  expect(o).toMatchObject({ price: { amount: 51400, currency: 'USD' }, bags: 0, refundable: null, selfTransfer: true, bookingUrl: 'https://kiwi.com/u/abc', source: { provider: 'Kiwi.com', dataType: 'live' } })
  const [a, b, , d] = o.slices[0].segments
  expect(a.depart).toBe('2027-02-16T02:05:00.000Z'); expect(d.arrive).toBe('2027-02-17T10:20:00.000Z'); expect(o.slices[0].minutes).toBe(1935)
  expect(a.toTz).toBe('-04:00'); expect(departZone(b)).toBe('-04:00'); expect(a.fromTz).toBeUndefined()
  expect(() => rank([o], 'departure', 1)).not.toThrow()
})
test('impossible times, missing prices and foreign links are dropped', () => {
  expect(kiwiOffer(trip({ segments: [{ ...viaSantoDomingo.segments[0], durationSeconds: 60 }] }), Q)).toBeNull()
  expect(kiwiOffer(trip(viaSantoDomingo, 0), Q)).toBeNull()
  expect(kiwiOffer(trip(viaSantoDomingo, 514, { bookingUrl: 'https://kiwi.com.evil.test/u/abc' }), Q)).toBeNull()
})
test('coming home from another city adds two tickets, each with its own link', async () => {
  const f = answer((a) => sse([a.flyFrom === 'BOG' ? trip(direct('BOG', 'MAD', '2027-02-15'), 764) : trip(direct('CDG', 'BOG', '2027-03-01'), 500, { bookingUrl: 'https://kiwi.com/u/home' })]))
  const [o] = await kiwi(f).search({ ...Q, slices: [Q.slices[0], { from: 'CDG', to: 'BOG', date: '2027-03-01' }] })
  expect(o.price.amount).toBe(126400); expect(o.bookingUrl).toBeUndefined(); expect(o.slices.map((s) => s.bookingUrl)).toEqual(['https://kiwi.com/u/abc', 'https://kiwi.com/u/home'])
})
test('checking a price again asks again, and an unexpected answer is an error', async () => {
  let price = 764
  const f = answer(() => sse([trip(direct('BOG', 'MAD', '2027-02-15'), price)])), p = kiwi(f), [o] = await p.search(Q)
  price = 800
  expect((await p.refreshOffer(o, Q))!.price.amount).toBe(80000)
  await expect(kiwi(answer(() => sse(null))).search({ ...Q, adults: 2 })).rejects.toMatchObject({ kind: 'bad-response' })
})
test('invented offers leave the list as soon as a real one arrives', async () => {
  const real: FlightProvider = { ...kiwi(), search: async () => [kiwiOffer(trip(viaSantoDomingo), Q)!] }, r = await searchFlights(Q, [real, ...flightProviders({})])
  expect(r.offers.map((o) => o.source.provider)).toEqual(['Kiwi.com']); expect(r.reports.map((x) => x.provider)).toEqual(['Kiwi.com'])
})
test('nothing is asked to Kiwi.com or trivago unless the owner turns it on', () => {
  expect(flightProviders({}).map((p) => p.name)).toEqual(['ATLAS estimates']); expect(flightProviders({ ATLAS_REAL_PRICES: 'on' }).map((p) => p.name)).toEqual(['Kiwi.com', 'ATLAS estimates'])
  expect(registry({}).find((p) => p.id === 'trivago')!.status).toBe('not-configured')
})
test('hotels keep the cheapest deal and claim only what trivago says', () => {
  const deal = (advertiser: string, price_per_night: string, ...ids: string[]) => ({ advertiser, price_per_night, currency: 'USD', deal_url: 'https://www.trivago.com.co/es-CO/lm/gran-hotel-inglés', price_attributes: ids.map((id) => ({ id })) })
  const hotel = { accommodation_id: '100-1', accommodation_name: 'Gran Hotel Inglés', hotel_rating: 5, review_rating: '9,6', review_count: '3.618', top_amenities: 'Wifi, Spa', latitude: 40.4, longitude: -3.7, deals: [deal('Trip.com', '$1.375'), deal('Hotel', '$1.184', 'breakfastIncluded')] }
  expect(trivagoStay(hotel, 'madrid', 2)).toMatchObject({ nightly: { amount: 118400, currency: 'USD' }, rating: 9.6, reviews: 3618, breakfast: true, freeCancellation: false, stepFree: false, mandatoryFees: null, source: { dataType: 'live', attribution: 'Hotel' } })
  expect(trivagoStay({ ...hotel, deals: [] }, 'madrid', 2)).toBeNull(); expect(trivagoStay({ ...hotel, hotel_rating: 0 }, 'madrid', 2)).toBeNull()
  expect(wholeUnits('US$ 1,184')).toBe(1184); expect(wholeUnits('$ 118.50')).toBeNull(); expect(wholeUnits('')).toBeNull()
})
