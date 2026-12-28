// Real prices with no account. Kiwi.com (flights) and trivago (stays) each run a public search server meant for AI tools (MCP over HTTP).
// Their site terms cover personal, non-commercial use, so this is off until the owner sets ATLAS_REAL_PRICES=on. Ask both before a copy goes online.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { major, sum } from '../domain/money.ts'
import { dedupe, type FlightProvider, type FlightSearch } from '../domain/providers.ts'
import { addDays, offsetMinutes, zonedToUtc } from '../domain/time.ts'
import type { City, FlightOffer, FlightSlice, StayOffer } from '../domain/types.ts'
import { airportTz } from '../domain/world.ts'
import { call, ProviderError } from './net.ts'
import { publicSite } from './site.ts'

/** Their terms allow personal use. A public site needs written permission first, so there 'on' is not enough. */
export const realPrices = (env = process.env) => env.ATLAS_REAL_PRICES === 'permitted' || (env.ATLAS_REAL_PRICES === 'on' && !publicSite(env))

const Answer = z.object({ result: z.object({ isError: z.boolean().optional(), structuredContent: z.record(z.string(), z.unknown()) }) })
async function ask(provider: string, url: string, name: string, args: object, o: { fresh?: boolean; signal?: AbortSignal; fetcher?: typeof fetch }) {
  // The answer comes as JSON or as a one-message event stream, as each server prefers
  const plain: typeof fetch = async (u, init) => {
    const r = await (o.fetcher ?? fetch)(u, init)
    if (!r.headers.get('content-type')?.includes('event-stream')) return r
    return new Response((await r.text()).split('\n').findLast((l) => l.startsWith('data:'))?.slice(5) ?? '', { status: r.status })
  }
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
  const r = Answer.safeParse(await call<unknown>(url, { provider, op: 'search', ttlMs: o.fresh ? undefined : 5 * 6e4, timeoutMs: 22_000, signal: o.signal, fetcher: plain, init: { method: 'POST', body, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' } } }))
  if (!r.success || r.data.result.isError) throw new ProviderError(provider, 'bad-response', 'The provider sent an unexpected answer')
  return r.data.result.structuredContent
}

// ---------------------------------------------------------------- flights
const code = z.string().regex(/^[A-Z]{3}$/), clock = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
const Leg = z.object({ segments: z.array(z.object({ from: code, to: code, departureTime: clock, arrivalTime: clock, durationSeconds: z.number().positive(), carrier: z.string(), carrierName: z.string().min(1).max(80), flightNumber: z.string().max(12).nullish() })).min(1).max(6) })
const Itinerary = z.object({ price: z.number().positive(), bookingUrl: z.url({ protocol: /^https$/, hostname: /(^|\.)kiwi\.com$/ }), baggage: z.object({ checkedBag: z.number().int().min(0) }).nullish(), outbound: Leg, inbound: Leg.nullish() })
const wall = (t: string) => Date.parse(`${t}Z`)

/** Kiwi.com gives wall clocks and durations but no time zones. The first airport's zone and the durations give every instant, and with it the offset of airports ATLAS does not know. */
function slice(leg: z.infer<typeof Leg>, tz: string): FlightSlice | null {
  let at = zonedToUtc(leg.segments[0].departureTime.slice(0, 10), (wall(leg.segments[0].departureTime) % 864e5) / 6e4, tz).getTime()
  const start = at, segments: FlightSlice['segments'] = []
  for (const [i, g] of leg.segments.entries()) {
    if (i) at += wall(g.departureTime) - wall(leg.segments[i - 1].arrivalTime)
    const depart = at, arrive = (at += g.durationSeconds * 1000), a = offset(g.from, g.departureTime, depart), b = offset(g.to, g.arrivalTime, arrive)
    if (a === null || b === null || (i && depart <= Date.parse(segments[i - 1].arrive))) return null
    segments.push({ from: g.from, to: g.to, carrier: g.carrierName, number: g.flightNumber ?? undefined, depart: new Date(depart).toISOString(), arrive: new Date(arrive).toISOString(), fromTz: a, toTz: b })
  }
  return { segments, minutes: Math.round((at - start) / 6e4) }
}
/** undefined when ATLAS knows the zone, null when the times cannot be right. */
function offset(airport: string, clockTime: string, instant: number): string | null | undefined {
  const min = Math.round((wall(clockTime) - instant) / 6e4), tz = airportTz(airport)
  if (tz) return offsetMinutes(instant, tz) === min ? undefined : null
  return Math.abs(min) <= 14 * 60 && min % 15 === 0 ? `${min < 0 ? '-' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}` : null
}

const identify = (slices: FlightSlice[]) => 'kiwi-' + createHash('sha1').update(JSON.stringify(slices.map((s) => s.segments.map((g) => [g.from, g.to, g.carrier, g.number, g.depart])))).digest('hex').slice(0, 16)
export function kiwiOffer(raw: unknown, q: FlightSearch): FlightOffer | null {
  const r = Itinerary.safeParse(raw)
  if (!r.success) return null // an incomplete offer is dropped, never patched with guesses
  const legs = [r.data.outbound, ...(r.data.inbound ? [r.data.inbound] : [])], slices: FlightSlice[] = []
  for (const l of legs) { const tz = airportTz(l.segments[0].from) ?? airportTz(slices.length ? q.slices[0].to : q.slices[0].from), s = tz && slice(l, tz); if (!s) return null; slices.push(s) }
  return {
    id: identify(slices), slices, price: major(r.data.price, 'USD'), cabin: q.cabin, bags: r.data.baggage ? Math.floor(r.data.baggage.checkedBag / (q.adults + q.children)) : null, refundable: null,
    // Kiwi.com does not say which connections are protected, so any change of airline counts as the traveller's own
    selfTransfer: legs.some((l) => new Set(l.segments.map((g) => g.carrier)).size > 1), bookingUrl: r.data.bookingUrl,
    source: { provider: 'Kiwi.com', retrievedAt: new Date().toISOString(), dataType: 'live', sourceUrl: 'https://www.kiwi.com' },
  }
}
/** Two one-way tickets sold separately, each with its own link. */
function pair(a: FlightOffer, b: FlightOffer): FlightOffer {
  const slices = [a, b].map((o) => ({ ...o.slices[0], bookingUrl: o.bookingUrl }))
  return { ...a, id: identify(slices), slices, price: sum([a.price, b.price], 'USD'), bags: a.bags === null || b.bags === null ? null : Math.min(a.bags, b.bags), selfTransfer: a.selfTransfer || b.selfTransfer, bookingUrl: undefined }
}

const CABIN = { economy: 'M', premium: 'W', business: 'C', first: 'F' } as const
export function kiwi(fetcher?: typeof fetch): FlightProvider {
  const search = async (q: FlightSearch, signal?: AbortSignal, fresh = false): Promise<FlightOffer[]> => {
    if (q.slices.length > 2 || q.adults > 9 || q.children > 8) return []
    const one = async (s: FlightSearch['slices'][number], back?: string) => {
      const day = (d: string) => d.split('-').reverse().join('/'), args = { flyFrom: s.from, flyTo: s.to, departureDate: day(s.date), ...(back && { returnDate: day(back) }), adults: q.adults, children: q.children, cabinClass: CABIN[q.cabin], currency: 'USD' }
      // Each answer holds 15 offers, cheapest first: the second question brings the comfortable ones the first leaves out
      const pages = await Promise.all([args, { ...args, max_sector_stopovers: 1 }].map((a) => ask('Kiwi.com', 'https://mcp.kiwi.com', 'search-flight', a, { fresh, signal, fetcher })))
      const own = { ...q, slices: [s, ...(back ? [{ from: s.to, to: s.from, date: back }] : [])] }
      return dedupe(pages.flatMap((p) => { if (!Array.isArray(p.itineraries)) throw new ProviderError('Kiwi.com', 'bad-response', 'The provider sent an unexpected answer'); return p.itineraries.flatMap((x) => kiwiOffer(x, own) ?? []) })).sort((a, b) => a.price.amount - b.price.amount)
    }
    const [out, back] = q.slices
    if (!back) return one(out)
    if (back.from === out.to && back.to === out.from) return one(out, back.date)
    const few = (l: FlightOffer[]) => dedupe([...l.slice(0, 4), ...l.toSorted((a, b) => a.slices[0].minutes - b.slices[0].minutes).slice(0, 3)])
    const [there, home] = (await Promise.all([one(out), one(back)])).map(few)
    return there.flatMap((a) => home.map((b) => pair(a, b))).sort((a, b) => a.price.amount - b.price.amount)
  }
  return {
    name: 'Kiwi.com', capabilities: () => ({ oneWay: true, roundTrip: true, multiCity: true, maxSlices: 2, booking: false }), search,
    refreshOffer: async (offer, q, signal) => (await search(q, signal, true)).find((o) => o.id === offer.id) ?? null,
  }
}

// ---------------------------------------------------------------- stays
/** "$1,184", "US$ 1.184": whole units with the separators of the asked language. Anything with decimals is refused rather than misread. */
export const wholeUnits = (s: string): number | null => (/\d/.test(s) && !/[.,]\d{1,2}\D*$/.test(s) ? Number(s.replace(/\D/g, '')) : null)
const Hotel = z.object({
  accommodation_id: z.string().max(60), accommodation_name: z.string().min(1).max(120), hotel_rating: z.number().int().min(1).max(5), review_rating: z.string().nullish(), review_count: z.string().nullish(), top_amenities: z.string().nullish(), latitude: z.number(), longitude: z.number(),
  deals: z.array(z.object({ advertiser: z.string().max(80), price_per_night: z.string(), currency: z.literal('USD'), deal_url: z.url({ protocol: /^https$/, hostname: /(^|\.)trivago\.[a-z.]+$/ }), price_attributes: z.array(z.object({ id: z.string() })).default([]) })),
})
export function trivagoStay(raw: unknown, cityId: string, capacity: number): StayOffer | null {
  const r = Hotel.safeParse(raw)
  if (!r.success) return null
  const h = r.data, deals = h.deals.flatMap((d) => { const n = wholeUnits(d.price_per_night); return n ? [{ ...d, n }] : [] }).sort((a, b) => a.n - b.n), deal = deals[0], rating = Number(h.review_rating?.replace(',', '.'))
  if (!deal) return null
  const has = (id: string) => deal.price_attributes.some((p) => p.id === id)
  return {
    id: `trivago-${h.accommodation_id}`, cityId, name: h.accommodation_name, kind: 'hotel', lat: h.latitude, lon: h.longitude, nightly: major(deal.n, 'USD'), capacity, comfort: h.hotel_rating, rating: rating > 0 && rating <= 10 ? rating : undefined, reviews: wholeUnits(h.review_count ?? '') ?? undefined,
    // Only what trivago states is true. City taxes and accessibility are not in its answer
    mandatoryFees: null, privateRoom: true, privateBath: false, breakfast: ['breakfastIncluded', 'halfBoard', 'fullBoard', 'allInclusive'].some(has), kitchen: false, wifi: /wi-?fi/i.test(h.top_amenities ?? ''), stepFree: false, freeCancellation: has('freeCancellation'),
    bookingUrl: deal.deal_url, source: { provider: 'trivago', retrievedAt: new Date().toISOString(), dataType: 'live', sourceUrl: 'https://www.trivago.com', attribution: deal.advertiser },
  }
}
// shortcut: always prices a room for one or two, so a family pays for more rooms than it may need. Send children's ages when travellers have them.
export async function trivago(q: { city: City; from: string; nights: number; guests: number; market: string; language: 'en' | 'es' }, fetcher?: typeof fetch): Promise<StayOffer[]> {
  const adults = Math.min(2, q.guests), args = { latitude: q.city.lat, longitude: q.city.lon, arrival: q.from, departure: addDays(q.from, q.nights), adults, rooms: 1, country: q.market, currency: 'USD', language: q.language === 'es' ? 'ES_CO' : 'EN_US' }
  const r = await ask('trivago', 'https://mcp.trivago.com/mcp', 'trivago-accommodation-radius-search', args, { fetcher })
  if (!Array.isArray(r.accommodations)) throw new ProviderError('trivago', 'bad-response', 'The provider sent an unexpected answer')
  return r.accommodations.flatMap((x) => trivagoStay(x, q.city.id, adults) ?? [])
}
