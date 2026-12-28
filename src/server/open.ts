// Live open-data providers that need no credentials.
import { z } from 'zod'
import type { LngLat } from '../domain/geo.ts'
import type { Rates, Source } from '../domain/types.ts'
import { call, ProviderError } from './net.ts'

const live = (provider: string, sourceUrl: string, attribution: string): Source => ({ provider, retrievedAt: new Date().toISOString(), dataType: 'live', sourceUrl, attribution })
const OSM = '© OpenStreetMap contributors, ODbL. Routing by the FOSSGIS Valhalla service.'
const VALHALLA = process.env.VALHALLA_URL ?? 'https://valhalla1.openstreetmap.de'
const HOUR = 36e5

const Point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
export const RouteQuery = z.object({ points: z.array(Point).min(2).max(12), mode: z.enum(['pedestrian', 'bicycle', 'auto']), avoidTolls: z.boolean().default(false), avoidFerries: z.boolean().default(false), profile: z.boolean().default(false) })
export const MatrixQuery = z.object({ from: z.array(Point).min(1).max(12), to: z.array(Point).min(1).max(24), mode: z.enum(['pedestrian', 'auto']) })
export const IsochroneQuery = z.object({ at: Point, minutes: z.array(z.number().int().min(5).max(60)).min(1).max(3) })

export function decodePolyline(s: string): LngLat[] {
  const out: LngLat[] = []
  let i = 0, lat = 0, lon = 0
  const next = () => { let r = 0, shift = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << shift; shift += 5 } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1 }
  while (i < s.length) { lat += next(); lon += next(); out.push([lon / 1e6, lat / 1e6]) }
  return out
}
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export async function route(q: z.infer<typeof RouteQuery>) {
  const costing_options = q.mode === 'auto' ? { auto: { use_tolls: q.avoidTolls ? 0 : 0.5, use_ferry: q.avoidFerries ? 0 : 0.5 } } : undefined
  const r = await call<any>(`${VALHALLA}/route`, { provider: 'Valhalla', op: `route ${q.mode}`, ttlMs: 24 * HOUR, timeoutMs: 20_000, init: post({ locations: q.points, costing: q.mode, costing_options, directions_type: 'none' }) })
  if (!r.trip?.legs?.length) throw new ProviderError('Valhalla', 'bad-response', 'No route was returned')
  const legs = r.trip.legs.map((l: any) => ({ minutes: Math.max(1, Math.round(l.summary.time / 60)), km: Math.round(l.summary.length * 10) / 10, path: decodePolyline(l.shape), hasToll: !!l.summary.has_toll, hasFerry: !!l.summary.has_ferry }))
  let elevation: [number, number][] | undefined
  if (q.profile) {
    const all: LngLat[] = legs.flatMap((l: { path: LngLat[] }) => l.path), step = Math.max(1, Math.floor(all.length / 180))
    const h = await call<any>(`${VALHALLA}/height`, { provider: 'Valhalla', op: 'elevation', ttlMs: 24 * HOUR, init: post({ range: true, shape: all.filter((_, i) => i % step === 0).map(([lon, lat]) => ({ lat, lon })) }) }).catch(() => null)
    elevation = h?.range_height?.filter((x: [number, number | null]) => x[1] !== null)
  }
  return { legs, elevation, source: live('Valhalla', 'https://valhalla.openstreetmap.de', OSM) }
}
export async function matrix(q: z.infer<typeof MatrixQuery>) {
  // The public server answers at most 100 pairs per request
  const rows: any[][] = [], step = Math.floor(100 / q.to.length)
  for (let i = 0; i < q.from.length; i += step) {
    const r = await call<any>(`${VALHALLA}/sources_to_targets`, { provider: 'Valhalla', op: `matrix ${q.mode}`, ttlMs: 24 * HOUR, timeoutMs: 20_000, init: post({ sources: q.from.slice(i, i + step), targets: q.to, costing: q.mode }) })
    if (!Array.isArray(r.sources_to_targets)) throw new ProviderError('Valhalla', 'bad-response', 'No matrix was returned')
    rows.push(...r.sources_to_targets)
  }
  return { minutes: rows.map((row: any[]) => row.map((x) => (x.time == null ? null : Math.round(x.time / 60)))) as (number | null)[][], source: live('Valhalla', 'https://valhalla.openstreetmap.de', OSM) }
}
export async function isochrone(q: z.infer<typeof IsochroneQuery>) {
  const geojson = await call<any>(`${VALHALLA}/isochrone`, { provider: 'Valhalla', op: 'isochrone', ttlMs: 24 * HOUR, timeoutMs: 20_000, init: post({ locations: [q.at], costing: 'pedestrian', polygons: true, contours: q.minutes.map((time) => ({ time })) }) })
  if (geojson.type !== 'FeatureCollection') throw new ProviderError('Valhalla', 'bad-response', 'No area was returned')
  return { geojson, source: live('Valhalla', 'https://valhalla.openstreetmap.de', OSM) }
}

export type Forecast = { now?: { temp: number; code: number }; days: { date: string; hi: number; lo: number; rain: number | null; code: number }[]; source: Source }
/** Short-term forecast only. Dates past the provider horizon simply are not in the answer. */
export async function forecast(lat: number, lon: number): Promise<Forecast> {
  const r = await call<any>(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&forecast_days=14&timezone=auto`, { provider: 'Open-Meteo', op: 'forecast', ttlMs: HOUR })
  if (!Array.isArray(r.daily?.time)) throw new ProviderError('Open-Meteo', 'bad-response', 'No forecast was returned')
  const d = r.daily
  return { now: typeof r.current?.temperature_2m === 'number' ? { temp: r.current.temperature_2m, code: r.current.weather_code } : undefined, days: d.time.map((date: string, i: number) => ({ date, hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], rain: d.precipitation_probability_max[i], code: d.weather_code[i] })), source: live('Open-Meteo', 'https://open-meteo.com', 'Weather data by Open-Meteo.com, CC BY 4.0') }
}

const RateRows = z.array(z.object({ date: z.string(), base: z.literal('USD'), quote: z.string(), rate: z.number().positive() }))
export async function rates(): Promise<Rates> {
  const rows = RateRows.safeParse(await call<unknown>('https://api.frankfurter.dev/v2/rates?base=USD', { provider: 'Frankfurter', op: 'rates', ttlMs: 6 * HOUR }))
  if (!rows.success) throw new ProviderError('Frankfurter', 'bad-response', 'No rates were returned')
  const eur = rows.data.find((r) => r.quote === 'EUR')
  if (!eur) throw new ProviderError('Frankfurter', 'bad-response', 'The rates were incomplete')
  return { base: 'USD', date: eur.date, rates: Object.fromEntries(rows.data.filter((r) => /^[A-Z]{3}$/.test(r.quote)).map((r) => [r.quote, r.rate])), source: live('Frankfurter', 'https://frankfurter.dev', 'Central bank reference rates via Frankfurter. Card issuers add their own rate and fees.') }
}
