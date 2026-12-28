// Concerts, sport and theatre from the Ticketmaster Discovery API. Tickets are bought on their site.
import { z } from 'zod'
import { major } from '../domain/money.ts'
import type { Money, Source } from '../domain/types.ts'
import { call, ProviderError } from './net.ts'

export type Happening = { id: string; title: string; date: string; time?: string; venue?: string; lat?: number; lon?: number; kind?: string; price?: Money; image?: string; url: string; source: Source }
const Raw = z.object({ _embedded: z.object({ events: z.array(z.unknown()) }).optional() })
const number = z.coerce.number()
const Event = z.object({
  id: z.string(), name: z.string(), url: z.url({ protocol: /^https?$/ }), dates: z.object({ start: z.object({ localDate: z.string().regex(/^\d{4}-\d\d-\d\d$/), localTime: z.string().regex(/^\d\d:\d\d/).optional().catch(undefined) }) }),
  images: z.array(z.object({ url: z.url({ protocol: /^https$/ }), width: z.number() })).default([]), classifications: z.array(z.object({ segment: z.object({ name: z.string() }).optional() })).default([]),
  priceRanges: z.array(z.object({ min: z.number(), currency: z.string().regex(/^[A-Z]{3}$/) })).default([]).catch([]), _embedded: z.object({ venues: z.array(z.object({ name: z.string().optional(), location: z.object({ latitude: number, longitude: number }).optional() })).default([]) }).optional(),
})

/** Ticketmaster filters by geohash. */
export function geohash(lat: number, lon: number, length = 6): string {
  const box = [[-180, 180], [-90, 90]], at = [lon, lat]
  let out = ''
  for (let i = 0, bits = 0; out.length < length; i++) {
    const r = box[i % 2], mid = (r[0] + r[1]) / 2, high = at[i % 2] >= mid
    r[high ? 0 : 1] = mid; bits = bits * 2 + (high ? 1 : 0)
    if (i % 5 === 4) { out += '0123456789bcdefghjkmnpqrstuvwxyz'[bits]; bits = 0 }
  }
  return out
}
export async function events(q: { lat: number; lon: number; from: string; to: string }, key: string, fetcher?: typeof fetch): Promise<Happening[]> {
  const search = new URLSearchParams({ apikey: key, geoPoint: geohash(q.lat, q.lon), radius: '30', unit: 'km', startDateTime: `${q.from}T00:00:00Z`, endDateTime: `${q.to}T23:59:59Z`, size: '30', sort: 'relevance,desc', locale: '*' })
  const r = Raw.safeParse(await call<unknown>(`https://app.ticketmaster.com/discovery/v2/events.json?${search}`, { provider: 'Ticketmaster', op: 'events', ttlMs: 36e5, fetcher }))
  if (!r.success) throw new ProviderError('Ticketmaster', 'bad-response', 'No events were returned')
  const source: Source = { provider: 'Ticketmaster', retrievedAt: new Date().toISOString(), dataType: 'live', sourceUrl: 'https://www.ticketmaster.com' }
  return (r.data._embedded?.events ?? []).flatMap((x) => {
    const e = Event.safeParse(x)
    if (!e.success) return []
    const d = e.data, v = d._embedded?.venues[0], p = d.priceRanges[0]
    return [{ id: d.id, title: d.name, date: d.dates.start.localDate, time: d.dates.start.localTime?.slice(0, 5), venue: v?.name, lat: v?.location?.latitude, lon: v?.location?.longitude, kind: d.classifications[0]?.segment?.name, price: p && major(p.min, p.currency), image: d.images.toSorted((a, b) => Math.abs(a.width - 480) - Math.abs(b.width - 480))[0]?.url, url: d.url, source }]
  }).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
}
