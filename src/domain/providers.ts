import { z } from 'zod'
import { distanceKm } from './geo.ts'
import { usd } from './money.ts'
import { diffDays, local, weekday, zonedToUtc } from './time.ts'
import { Cabin, type City, type FlightOffer, type FlightSlice, type Segment, type Source, type Standing, type StayOffer, type Terms } from './types.ts'
import { airportTz, airports, arriveZone, departZone } from './world.ts'

export const FlightSearch = z.object({
  slices: z.array(z.object({ from: z.string().regex(/^[A-Z]{3}$/), to: z.string().regex(/^[A-Z]{3}$/), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).min(1).max(6),
  adults: z.number().int().min(1).max(12), children: z.number().int().min(0).max(11), cabin: Cabin,
})
export type FlightSearch = z.infer<typeof FlightSearch>
export type StaySearch = { city: City; checkIn: string; nights: number; guests: number }
export type ProviderStatus = 'connected' | 'demo' | 'not-configured' | 'requires-approval' | 'unavailable'
export type ProviderCapabilities = { oneWay: boolean; roundTrip: boolean; multiCity: boolean; maxSlices: number; booking: false }

export interface FlightProvider {
  name: string
  capabilities(): ProviderCapabilities
  search(q: FlightSearch, signal?: AbortSignal): Promise<FlightOffer[]>
  refreshOffer(offer: FlightOffer, q: FlightSearch, signal?: AbortSignal): Promise<FlightOffer | null>
}

/** Deterministic randomness: the same key always gives the same demonstration data. */
export function seeded(key: string): () => number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export const demoSource = (): Source => ({ provider: 'ATLAS', retrievedAt: new Date().toISOString(), dataType: 'estimated', attribution: 'Calculated from distance, season and city prices. Not an offer.' })
/** A stay whose real position is known. Estimates and places typed by hand have none, so nothing may point at one. */
export const hasPlace = (o: StayOffer | null | undefined): o is StayOffer => !!o && !invented(o) && o.source.dataType !== 'user'
/** An estimate standing in for a flight or a place nobody has chosen yet. */
export const invented = (o: { id: string } | null | undefined): boolean => !!o?.id.startsWith('demo-')

// Fictional names on purpose: no real airline is implied.
const CARRIER = 'Estimated flight'
const HUBS = ['PTY', 'MIA', 'JFK', 'LAX', 'DFW', 'ATL', 'MEX', 'GRU', 'LIM', 'MAD', 'LHR', 'CDG', 'FRA', 'AMS', 'IST', 'DOH', 'DXB', 'SIN', 'HKG', 'ICN', 'NRT', 'BKK', 'SYD', 'ADD'].filter((h) => airports[h])
const MAX_NONSTOP_KM = 9800
const CABIN = { economy: 1, premium: 1.7, business: 3.4, first: 5.5 }
const blockMinutes = (km: number) => Math.round((km / 860) * 60 + 35)
export const airKm = (a: string, b: string) => distanceKm(airports[a], airports[b])

type Kind = 'direct' | 'fast' | 'balanced' | 'cheap'
export type SliceOption = { kind: Kind; slice: FlightSlice; cents: number; stops: number; overnight: boolean }

const vias = new Map<string, string[][]>()
/** Up to four plausible connection routings, least detour first. */
function routings(from: string, to: string): string[][] {
  const key = from + to
  if (vias.has(key)) return vias.get(key)!
  const direct = airKm(from, to)
  const ok = (km: number) => km > 250 && km < 12800
  const usable = HUBS.filter((h) => h !== from && h !== to)
  let list = usable.map((h) => ({ via: [h], legs: [airKm(from, h), airKm(h, to)] }))
  let good = list.filter((r) => r.legs.every(ok) && r.legs[0] + r.legs[1] < direct * 1.45 + 400)
  if (!good.length && direct > MAX_NONSTOP_KM) {
    list = usable.flatMap((h) => usable.filter((g) => g !== h).map((g) => ({ via: [h, g], legs: [airKm(from, h), airKm(h, g), airKm(g, to)] })))
    good = list.filter((r) => r.legs.every(ok))
  }
  const total = (r: { legs: number[] }) => r.legs.reduce((s, x) => s + x, 0)
  const out = good.sort((a, b) => total(a) - total(b)).slice(0, 4).map((r) => r.via)
  vias.set(key, out)
  return out
}

/** Demonstration options for one direction. Fares are per adult, economy, before party size and cabin. */
export function demoSlice(from: string, to: string, date: string): SliceOption[] {
  if (from === to || !airports[from] || !airports[to]) return []
  const rnd = seeded(`${from}${to}${date}`)
  const km = airKm(from, to), month = +date.slice(5, 7)
  const season = [6, 7, 8, 12].includes(month) ? 1.16 : [2, 9, 11].includes(month) ? 0.9 : 1
  const wd = weekday(date)
  const base = (35 + 2.2 * Math.sqrt(km) + 0.024 * km) * season * (wd === 1 || wd === 2 ? 0.94 : wd >= 4 ? 1.06 : 1) * (0.93 + rnd() * 0.14)
  const build = (kind: Kind, via: string[], factor: number, hour: number, wait: [number, number]): SliceOption => {
    const stops = [from, ...via, to]
    const segments: Segment[] = []
    let t = zonedToUtc(date, hour * 60 + Math.floor(rnd() * 12) * 5, airportTz(from)!)
    const begin = t
    let overnight = false
    for (let i = 0; i < stops.length - 1; i++) {
      const arrive = new Date(t.getTime() + blockMinutes(airKm(stops[i], stops[i + 1])) * 6e4)
      segments.push({ from: stops[i], to: stops[i + 1], carrier: CARRIER, depart: t.toISOString(), arrive: arrive.toISOString() })
      if (i === stops.length - 2) { t = arrive; break }
      const pause = wait[0] + Math.round((rnd() * (wait[1] - wait[0])) / 5) * 5
      const next = new Date(arrive.getTime() + pause * 6e4)
      const tz = airportTz(stops[i + 1])!
      overnight ||= pause >= 360 && local(arrive, tz).date !== local(next, tz).date
      t = next
    }
    return { kind, slice: { segments, minutes: Math.round((t.getTime() - begin.getTime()) / 6e4) }, cents: Math.round(base * factor) * 100, stops: via.length, overnight }
  }
  const [a, b = a, c = b] = routings(from, to)
  const out: SliceOption[] = []
  if (km <= MAX_NONSTOP_KM) out.push(build('direct', [], 1.14, 8 + Math.floor(rnd() * 4), [0, 0]))
  if (a) {
    if (km > MAX_NONSTOP_KM) out.push(build('fast', a, 1.12, 7 + Math.floor(rnd() * 3), [85, 140]))
    if (km > 1200) {
      out.push(build('balanced', b, 0.97, 10 + Math.floor(rnd() * 5), [120, 230]))
      out.push(build('cheap', c, 0.84, 15 + Math.floor(rnd() * 5), [260, 620]))
    }
  }
  if (km <= 1200) out.push(build('cheap', [], 0.82, 5 + Math.floor(rnd() * 2), [0, 0]))
  return out
}

const oneWayFactor = (slices: number) => (slices === 1 ? 1.2 : 1)
/** Child fares at 75 percent, rounded once per party so slices and offers agree. */
export const partyCents = (cents: number, adults: number, children: number, cabin: Cabin, slices: number) => Math.round((cents * (adults * 100 + children * 75) * Math.round(CABIN[cabin] * 10) * Math.round(oneWayFactor(slices) * 10)) / 10000)

export function assemble(options: SliceOption[], q: FlightSearch): FlightOffer {
  return {
    id: 'demo-' + options.map((o, i) => `${q.slices[i].from}${q.slices[i].to}${q.slices[i].date.replaceAll('-', '')}${o.kind}`).join('-') + `-${q.adults}${q.children}${q.cabin[0]}`,
    slices: options.map((o) => o.slice),
    price: { currency: 'USD', amount: options.reduce((s, o) => s + partyCents(o.cents, q.adults, q.children, q.cabin, options.length), 0) },
    cabin: q.cabin, bags: null, refundable: null, selfTransfer: false, source: demoSource(),
  }
}

export function demoFlights(q: FlightSearch): FlightOffer[] {
  const slices = q.slices.map((s) => demoSlice(s.from, s.to, s.date))
  if (slices.some((s) => !s.length)) return []
  const order: Kind[] = ['direct', 'fast', 'balanced', 'cheap']
  const fallback = (opts: SliceOption[], k: Kind) => opts.find((o) => o.kind === k) ?? opts[0]
  const offers = order.filter((k) => slices.some((s) => s.some((o) => o.kind === k))).map((k) => assemble(slices.map((s) => fallback(s, k)), q))
  return [...new Map(offers.map((o) => [o.id, o])).values()]
}

export const demoFlightProvider: FlightProvider = {
  name: 'ATLAS estimates', capabilities: () => ({ oneWay: true, roundTrip: true, multiCity: true, maxSlices: 6, booking: false }),
  search: async (q) => demoFlights(q),
  refreshOffer: async (offer, q) => demoFlights(q).find((o) => o.id === offer.id) ?? null,
}

/** Genuinely different fare products stay separate: only identical flights sold with identical conditions collapse. */
export function dedupe(offers: FlightOffer[]): FlightOffer[] {
  const best = new Map<string, FlightOffer>()
  for (const o of offers) {
    const key = JSON.stringify([o.slices.map((s) => s.segments.map((g) => [g.from, g.to, g.carrier, g.depart])), o.cabin, o.bags, o.refundable, o.selfTransfer, o.price.currency])
    const prev = best.get(key)
    if (!prev || o.price.amount < prev.price.amount) best.set(key, o)
  }
  return [...best.values()]
}
const DAY = 864e5
/** Past the provider's own limit, or a day old when it gives none. What the traveller typed does not expire by itself. */
export const expired = (o: { source: Source }, now = Date.now()) => (o.source.expiresAt ? Date.parse(o.source.expiresAt) < now : o.source.dataType === 'live' && Date.parse(o.source.retrievedAt) < now - DAY)
/** True when the price was asked for other dates, nights or travellers. */
export const outdated = (o: { quoted?: Terms }, now: Terms) => !!o.quoted && (o.quoted.from !== now.from || o.quoted.nights !== now.nights || o.quoted.party !== now.party)
export const standing = (o: { id: string; source: Source; quoted?: Terms }, terms: Terms): Standing => (!invented(o) && (expired(o) || outdated(o, terms)) ? 'expired' : o.source.dataType)
/** The hours of a price typed without them are still the estimate's. */
export const guessedTimes = (o: FlightOffer | null) => !!o?.slices.some((s) => s.segments.some((g) => g.carrier === CARRIER))
export const totalMinutes = (o: FlightOffer) => o.slices.reduce((s, x) => s + x.minutes, 0)
export const connections = (o: FlightOffer) => o.slices.reduce((s, x) => s + x.segments.length - 1, 0)

export const RANKINGS = ['best', 'cheapest', 'fastest', 'fewest', 'departure', 'arrival'] as const
export type Ranking = (typeof RANKINGS)[number]
/** Best overall = price + $18 per travel hour + $45 per connection + $120 if self-transfer + $35 without a bag, per traveller. */
export function bestScore(o: FlightOffer, party: number): number {
  return o.price.amount / 100 + party * ((totalMinutes(o) / 60) * 18 + connections(o) * 45 + (o.selfTransfer ? 120 : 0) + (o.bags === 0 ? 35 : 0))
}
export function rank(offers: FlightOffer[], by: Ranking, party: number): FlightOffer[] {
  // Civilised hours: as close as possible to leaving at 10:00 or landing at 15:00
  const f: Record<Ranking, (o: FlightOffer) => number> = {
    best: (o) => bestScore(o, party), cheapest: (o) => o.price.amount, fastest: totalMinutes, fewest: (o) => connections(o) * 1e5 + totalMinutes(o),
    departure: (o) => o.slices.reduce((s, x) => s + Math.abs(local(x.segments[0].depart, departZone(x.segments[0])).minutes - 600), 0),
    arrival: (o) => o.slices.reduce((s, x) => s + Math.abs(local(x.segments.at(-1)!.arrive, arriveZone(x.segments.at(-1)!)).minutes - 900), 0),
  }
  return offers.toSorted((a, b) => f[by](a) - f[by](b))
}

const STAYS: [kind: StayOffer['kind'], name: string, factor: number, comfort: number, capacity: number][] = [['guesthouse', 'Simple stay', 0.6, 2, 2], ['hotel', 'Comfortable stay', 0.95, 3, 2], ['apartment', 'Apartment', 1.05, 3, 4], ['hotel', 'Upscale stay', 1.5, 5, 2]]
/** What each level usually costs in a city, taxes included. Not properties: the point is the city centre, until the traveller chooses a real place. */
export const demoStays = (c: City): StayOffer[] => STAYS.map(([kind, name, factor, comfort, capacity], i) => ({
  id: `demo-${c.id}-${i}`, cityId: c.id, name, kind, lat: c.lat, lon: c.lon, nightly: usd(Math.max(12, Math.round(c.nightly * factor))), capacity, comfort, mandatoryFees: usd(0),
  privateRoom: true, privateBath: false, breakfast: false, kitchen: false, wifi: false, stepFree: false, freeCancellation: false, source: demoSource(),
}))

export const flightDates = (o: FlightOffer) => o.slices.map((s) => {
  const a = s.segments[0], b = s.segments.at(-1)!
  const da = local(a.depart, departZone(a)), db = local(b.arrive, arriveZone(b))
  return { from: a.from, to: b.to, depart: da, arrive: db, nights: diffDays(da.date, db.date) }
})
