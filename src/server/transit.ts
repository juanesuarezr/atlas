// Real departures from Transitous, a community timetable service. Non-commercial use, credit required: transitous.org/sources
import { z } from 'zod'
import type { LngLat } from '../domain/geo.ts'
import { addDays } from '../domain/time.ts'
import type { Mode, Source } from '../domain/types.ts'
import { call, ProviderError } from './net.ts'

const Point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
export const TransitQuery = z.object({ from: Point, to: Point, at: z.iso.datetime() })

const Stop = z.object({ name: z.string(), lat: z.number(), lon: z.number() })
const Raw = z.object({ itineraries: z.array(z.object({
  duration: z.number(), startTime: z.string(), endTime: z.string(), transfers: z.number(),
  legs: z.array(z.object({ mode: z.string(), duration: z.number(), from: Stop, to: Stop, startTime: z.string(), endTime: z.string(), displayName: z.string().nullish(), routeShortName: z.string().nullish(), headsign: z.string().nullish(), agencyName: z.string().nullish(), agencyUrl: z.string().nullish(), legGeometry: z.object({ points: z.string(), precision: z.number() }).nullish() })),
})) })
export type Ride = { mode: string; name: string; to: string; agency?: string; url?: string; from: string; until: string; depart: string; arrive: string; minutes: number }
export type Departure = { depart: string; arrive: string; minutes: number; transfers: number; mode: Mode; rides: Ride[]; path: LngLat[] }
/** `shifted` is set when the operator has not published that date yet and the same weekday of a nearer week was used. */
export type Departures = { list: Departure[]; shifted?: string; source: Source }

export function decode(s: string, precision: number): LngLat[] {
  const out: LngLat[] = [], f = 10 ** precision
  let i = 0, lat = 0, lon = 0
  // Multiplication instead of shifts: precision 7 overflows 32-bit integers
  const next = () => { let r = 0, k = 1, b; do { b = s.charCodeAt(i++) - 63; r += (b & 31) * k; k *= 32 } while (b >= 32); return r % 2 ? -(r + 1) / 2 : r / 2 }
  while (i < s.length) { lat += next(); lon += next(); out.push([lon / f, lat / f]) }
  return out
}
const modeOf = (m: string): Mode | null => (m === 'FERRY' ? 'ferry' : /RAIL|LONG_DISTANCE|SUBWAY|TRAM|SUBURBAN|FUNICULAR/.test(m) ? 'train' : /BUS|COACH/.test(m) ? 'bus' : null)

export function normalizeRides(raw: unknown): Departure[] {
  const r = Raw.safeParse(raw)
  if (!r.success) throw new ProviderError('Transitous', 'bad-response', 'The timetable answer was not understood')
  return r.data.itineraries.flatMap((x) => {
    const moving = x.legs.filter((l) => l.mode !== 'WALK'), main = moving.toSorted((a, b) => b.duration - a.duration)[0], mode = main && modeOf(main.mode)
    if (!mode || moving.some((l) => !modeOf(l.mode))) return [] // walking only, or a flight: ATLAS compares those elsewhere
    const path = x.legs.flatMap((l) => (l.legGeometry ? decode(l.legGeometry.points, l.legGeometry.precision) : [])), step = Math.max(1, Math.ceil(path.length / 1500))
    return [{ depart: x.startTime, arrive: x.endTime, minutes: Math.round(x.duration / 60), transfers: Math.max(0, moving.length - 1), mode, path: path.filter((_, i) => i % step === 0 || i === path.length - 1),
      rides: moving.map((l) => ({ mode: l.mode, name: l.displayName || l.routeShortName || l.mode.toLowerCase().replaceAll('_', ' '), to: l.headsign || l.to.name, agency: l.agencyName ?? undefined, url: l.agencyUrl && /^https?:\/\//.test(l.agencyUrl) ? l.agencyUrl : undefined, from: l.from.name, until: l.to.name, depart: l.startTime, arrive: l.endTime, minutes: Math.round(l.duration / 60) })) }]
  })
}

export async function departures(q: z.infer<typeof TransitQuery>, now = new Date(), fetcher?: typeof fetch): Promise<Departures> {
  const contact = process.env.ATLAS_CONTACT, ask = async (at: string) => normalizeRides(await call<unknown>(`https://api.transitous.org/api/v5/plan?${new URLSearchParams({ fromPlace: `${q.from.lat},${q.from.lon}`, toPlace: `${q.to.lat},${q.to.lon}`, time: at, numItineraries: '5' })}`, { provider: 'Transitous', op: 'departures', ttlMs: 6 * 36e5, timeoutMs: 25_000, fetcher, init: { headers: { 'user-agent': `atlas-local/0.2${contact ? ` (${contact})` : ''}` } } }))
  const source: Source = { provider: 'Transitous', retrievedAt: new Date().toISOString(), dataType: 'live', sourceUrl: 'https://transitous.org/sources/', attribution: 'Timetables from the operators listed by Transitous. Map data © OpenStreetMap contributors.' }
  const list = await ask(q.at)
  if (list.length) return { list, source }
  // Timetables are rarely published months ahead: look at the same weekday next week and say so
  const today = now.toISOString().slice(0, 10), away = Math.round((Date.parse(q.at.slice(0, 10)) - Date.parse(today)) / 864e5)
  if (away <= 14) return { list, source }
  const near = addDays(today, 7 + (away % 7)), later = await ask(near + q.at.slice(10))
  return { list: later, shifted: later.length ? near : undefined, source: { ...source, dataType: 'cached' } }
}
