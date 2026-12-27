import { z } from 'zod'
import { distanceKm } from './geo.ts'
import { usd } from './money.ts'
import { addDays, diffDays, local, weekday, zonedToUtc } from './time.ts'
import { Cabin, type City, type FlightOffer, type FlightSlice, type Segment, type Source, type StayOffer } from './types.ts'
import { airportTz, airports, places, restaurants } from './world.ts'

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
export interface StayProvider { name: string; search(q: StaySearch): Promise<StayOffer[]> }

/** Deterministic randomness: the same key always gives the same demonstration data. */
export function seeded(key: string): () => number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export const demoSource = (): Source => ({ provider: 'ATLAS Demo', retrievedAt: new Date().toISOString(), dataType: 'demo', attribution: 'Synthetic offer generated for demonstration. Not real inventory.' })

// Fictional names on purpose: no real airline is implied.
const CARRIERS = ['Meridian Demo Air', 'Halcyon Demo Air', 'Solstice Demo Air', 'Tradewind Demo Air', 'Parallel Demo Air']
const HUBS = ['PTY', 'MIA', 'JFK', 'LAX', 'DFW', 'ATL', 'MEX', 'GRU', 'LIM', 'MAD', 'LHR', 'CDG', 'FRA', 'AMS', 'IST', 'DOH', 'DXB', 'SIN', 'HKG', 'ICN', 'NRT', 'BKK', 'SYD', 'ADD'].filter((h) => airports[h])
const MAX_NONSTOP_KM = 9800
const CABIN = { economy: 1, premium: 1.7, business: 3.4, first: 5.5 }
const blockMinutes = (km: number) => Math.round((km / 860) * 60 + 35)
export const airKm = (a: string, b: string) => distanceKm(airports[a], airports[b])

type Kind = 'direct' | 'fast' | 'balanced' | 'cheap' | 'self'
export type SliceOption = { kind: Kind; slice: FlightSlice; cents: number; bags: number; stops: number; overnight: boolean }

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
    const carrier = CARRIERS[Math.floor(rnd() * CARRIERS.length)]
    let overnight = false
    for (let i = 0; i < stops.length - 1; i++) {
      const arrive = new Date(t.getTime() + blockMinutes(airKm(stops[i], stops[i + 1])) * 6e4)
      segments.push({ from: stops[i], to: stops[i + 1], carrier: kind === 'self' && i ? CARRIERS[(CARRIERS.indexOf(carrier) + 1) % 5] : carrier, depart: t.toISOString(), arrive: arrive.toISOString() })
      if (i === stops.length - 2) { t = arrive; break }
      const pause = wait[0] + Math.round((rnd() * (wait[1] - wait[0])) / 5) * 5
      const next = new Date(arrive.getTime() + pause * 6e4)
      const tz = airportTz(stops[i + 1])!
      overnight ||= pause >= 360 && local(arrive, tz).date !== local(next, tz).date
      t = next
    }
    return { kind, slice: { segments, minutes: Math.round((t.getTime() - begin.getTime()) / 6e4) }, cents: Math.round(base * factor) * 100, bags: kind === 'cheap' || kind === 'self' ? 0 : 1, stops: via.length, overnight }
  }
  const [a, b = a, c = b] = routings(from, to)
  const out: SliceOption[] = []
  if (km <= MAX_NONSTOP_KM) out.push(build('direct', [], 1.14, 8 + Math.floor(rnd() * 4), [0, 0]))
  if (a) {
    if (km > MAX_NONSTOP_KM) out.push(build('fast', a, 1.12, 7 + Math.floor(rnd() * 3), [85, 140]))
    if (km > 1200) {
      out.push(build('balanced', b, 0.97, 10 + Math.floor(rnd() * 5), [120, 230]))
      out.push(build('cheap', c, 0.84, 15 + Math.floor(rnd() * 5), [260, 620]))
      out.push(build('self', a, 0.76, 6 + Math.floor(rnd() * 3), [240, 420]))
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
    cabin: q.cabin, bags: Math.min(...options.map((o) => o.bags)), refundable: options.every((o) => o.kind === 'direct' || o.kind === 'fast'),
    selfTransfer: options.some((o) => o.kind === 'self'), source: demoSource(),
  }
}

export function demoFlights(q: FlightSearch): FlightOffer[] {
  const slices = q.slices.map((s) => demoSlice(s.from, s.to, s.date))
  if (slices.some((s) => !s.length)) return []
  const order: Kind[] = ['direct', 'fast', 'balanced', 'cheap', 'self']
  const fallback = (opts: SliceOption[], k: Kind) => opts.find((o) => o.kind === k) ?? (k === 'self' || k === 'cheap' ? opts.find((o) => o.kind === 'cheap') : undefined) ?? opts[0]
  const offers = order.filter((k) => slices.some((s) => s.some((o) => o.kind === k))).map((k) => assemble(slices.map((s) => fallback(s, k)), q))
  return [...new Map(offers.map((o) => [o.id, o])).values()]
}

export const demoFlightProvider: FlightProvider = {
  name: 'ATLAS Demo', capabilities: () => ({ oneWay: true, roundTrip: true, multiCity: true, maxSlices: 6, booking: false }),
  search: async (q) => demoFlights(q),
  refreshOffer: async (offer, q) => demoFlights(q).find((o) => o.id === offer.id) ?? null,
}

/** Lowest demonstration fare per departure day, for flexible dates. */
export function demoFareCalendar(from: string, to: string, start: string, days: number): { date: string; cents: number }[] {
  return Array.from({ length: days }, (_, i) => addDays(start, i)).map((date) => ({ date, cents: Math.min(...demoSlice(from, to, date).map((o) => o.cents)) })).filter((x) => Number.isFinite(x.cents))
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
export const expired = (o: { source: Source }, now = Date.now()) => !!o.source.expiresAt && Date.parse(o.source.expiresAt) < now
export const totalMinutes = (o: FlightOffer) => o.slices.reduce((s, x) => s + x.minutes, 0)
export const connections = (o: FlightOffer) => o.slices.reduce((s, x) => s + x.segments.length - 1, 0)

export const RANKINGS = ['best', 'cheapest', 'fastest', 'fewest', 'departure', 'arrival'] as const
export type Ranking = (typeof RANKINGS)[number]
/** Best overall = price + $18 per travel hour + $45 per connection + $120 if self-transfer + $35 without a bag, per traveller. */
export function bestScore(o: FlightOffer, party: number): number {
  return o.price.amount / 100 + party * ((totalMinutes(o) / 60) * 18 + connections(o) * 45 + (o.selfTransfer ? 120 : 0) + (o.bags === 0 ? 35 : 0))
}
export function rank(offers: FlightOffer[], by: Ranking, party: number): FlightOffer[] {
  const localMin = (iso: string, code: string) => { const tz = airportTz(code); return tz ? local(iso, tz).minutes : 720 }
  // Civilised hours: as close as possible to leaving at 10:00 or landing at 15:00
  const f: Record<Ranking, (o: FlightOffer) => number> = {
    best: (o) => bestScore(o, party), cheapest: (o) => o.price.amount, fastest: totalMinutes, fewest: (o) => connections(o) * 1e5 + totalMinutes(o),
    departure: (o) => o.slices.reduce((s, x) => s + Math.abs(localMin(x.segments[0].depart, x.segments[0].from) - 600), 0),
    arrival: (o) => o.slices.reduce((s, x) => s + Math.abs(localMin(x.segments.at(-1)!.arrive, x.segments.at(-1)!.to) - 900), 0),
  }
  return offers.toSorted((a, b) => f[by](a) - f[by](b))
}

const STAYS: [StayOffer['kind'], string, number, number, number][] = [
  ['hostel', 'Lantern Hostel', 0.48, 1, 2], ['guesthouse', 'Cedar Guesthouse', 0.72, 2, 2], ['hotel', 'Compass Rooms', 0.86, 2, 2], ['apartment', 'Atrium Flat', 1.02, 3, 4], ['hotel', 'Meridian House', 1.1, 3, 2],
  ['guesthouse', 'Garden Court', 0.94, 3, 2], ['apartment', 'Corner Loft', 1.28, 4, 3], ['boutique', 'The Cartographer', 1.62, 4, 2], ['hotel', 'Equinox Hotel', 1.9, 5, 2], ['resort', 'Longitude Resort', 2.4, 5, 3],
]
const stayCache = new Map<string, StayOffer[]>()
/** Fictional properties, placed beside real landmarks so geography and travel times stay meaningful. */
export function demoStays(c: City): StayOffer[] {
  const hit = stayCache.get(c.id)
  if (hit) return hit
  const rnd = seeded('stay' + c.id)
  const anchors = [...places.filter((p) => p.cityId === c.id && !['mountain', 'lake', 'waterfall', 'beach'].includes(p.category)), ...restaurants.filter((r) => r.cityId === c.id).slice(0, 6)]
  const list = STAYS.map(([kind, name, factor, comfort, capacity], i): StayOffer => {
    const near = anchors.length ? anchors[Math.floor(rnd() * Math.min(anchors.length, 16))] : undefined
    const at = near ?? c, km = distanceKm(c, at)
    const nightly = Math.max(12, Math.round(c.nightly * factor * (1.1 - Math.min(0.28, km * 0.03)) * (0.94 + rnd() * 0.12)))
    return {
      id: `demo-${c.id}-${i}`, cityId: c.id, name, kind, lat: at.lat + (rnd() - 0.5) * 0.004, lon: at.lon + (rnd() - 0.5) * 0.004, near: near?.name,
      nightly: usd(nightly), capacity, comfort, mandatoryFees: i === 2 ? null : usd(i % 3 === 0 ? 0 : Math.max(1, Math.round(nightly * 0.04))),
      privateRoom: true, privateBath: kind !== 'hostel', breakfast: i % 3 === 1, kitchen: kind === 'apartment' || kind === 'hostel', wifi: true, stepFree: i % 2 === 0 && kind !== 'hostel', freeCancellation: i % 4 !== 3, source: demoSource(),
    }
  })
  stayCache.set(c.id, list)
  return list
}
export const demoStayProvider: StayProvider = { name: 'ATLAS Demo', search: async (q) => demoStays(q.city) }

export const flightDates = (o: FlightOffer) => o.slices.map((s) => {
  const a = s.segments[0], b = s.segments.at(-1)!
  const da = local(a.depart, airportTz(a.from) ?? 'UTC'), db = local(b.arrive, airportTz(b.to) ?? 'UTC')
  return { from: a.from, to: b.to, depart: da, arrive: db, nights: diffDays(da.date, db.date) }
})
