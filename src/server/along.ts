// Viewpoints, national parks and chargers beside a road, from OpenStreetMap through Overpass.
import { z } from 'zod'
import { distanceKm } from '../domain/geo.ts'
import { call, ProviderError } from './net.ts'
import { publicSite } from './site.ts'

export const AlongQuery = z.object({ path: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(2).max(40), charging: z.boolean().default(false) })
export type Sight = { id: string; name: string; kind: 'viewpoint' | 'national park' | 'charger'; lat: number; lon: number; url?: string; km: number }
const Raw = z.object({ elements: z.array(z.object({ type: z.string(), id: z.number(), lat: z.number().optional(), lon: z.number().optional(), center: z.object({ lat: z.number(), lon: z.number() }).optional(), tags: z.record(z.string(), z.string()).default({}) })) })

// The main Overpass server asks websites not to use it. Private.coffee welcomes any project, but is often busy
export async function along(q: z.infer<typeof AlongQuery>, fetcher?: typeof fetch): Promise<Sight[]> {
  const line = q.path.map(([lon, lat]) => `${lat.toFixed(3)},${lon.toFixed(3)}`).join(',')
  const ql = `[out:json][timeout:25];(nwr["tourism"="viewpoint"]["name"](around:4000,${line});relation["boundary"="national_park"]["name"](around:4000,${line});${q.charging ? `nwr["amenity"="charging_station"](around:1500,${line});` : ''});out tags center 300;`
  const r = Raw.safeParse(await call<unknown>(`https://${publicSite() ? 'overpass.private.coffee' : 'overpass-api.de'}/api/interpreter`, { provider: 'Overpass', op: 'along the road', ttlMs: 24 * 36e5, timeoutMs: 30_000, fetcher, init: { method: 'POST', body: `data=${encodeURIComponent(ql)}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } } }))
  if (!r.success) throw new ProviderError('Overpass', 'bad-response', 'No places were returned')
  const found = r.data.elements.flatMap((e): (Sight & { known: number })[] => {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, t = e.tags
    if (lat === undefined || lon === undefined) return []
    const kind = t.amenity === 'charging_station' ? 'charger' : t.boundary === 'national_park' ? 'national park' : 'viewpoint'
    let at = 0, best = Infinity, run = 0
    q.path.forEach(([x, y], i) => { if (i) run += distanceKm({ lat: q.path[i - 1][1], lon: q.path[i - 1][0] }, { lat: y, lon: x }); const d = distanceKm({ lat, lon }, { lat: y, lon: x }); if (d < best) { best = d; at = run } })
    return [{ id: `${e.type[0]}${e.id}`, name: t['name:en'] ?? t.name ?? t.operator ?? t.network ?? '', kind, lat, lon, url: /^https?:\/\//.test(t.website ?? '') ? t.website : undefined, km: Math.round(at), known: (t.wikidata ? 2 : 0) + (t.wikipedia ? 1 : 0) + (t.website ? 1 : 0) }]
  })
  // The best documented ones, spread by kind and shown in driving order
  return (['national park', 'viewpoint', 'charger'] as const).flatMap((k) => found.filter((x) => x.kind === k).sort((a, b) => b.known - a.known).slice(0, k === 'viewpoint' ? 8 : 6)).sort((a, b) => a.km - b.km).map((x): Sight => ({ id: x.id, name: x.name, kind: x.kind, lat: x.lat, lon: x.lon, url: x.url, km: x.km }))
}
