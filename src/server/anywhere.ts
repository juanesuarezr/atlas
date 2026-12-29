// Cities outside the bundled ones: where they are, and what travellers wrote about them.
import { z } from 'zod'
import { PlanError } from '../domain/trip.ts'
import { adopt } from '../domain/world.ts'
import { call, ProviderError } from './net.ts'
import { route } from './open.ts'
import { chosen, listings } from './wikitext.ts'

const DAY = 864e5
const Found = z.object({ name: z.string().min(1).max(60), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), country_code: z.string().regex(/^[A-Z]{2}$/), timezone: z.string().min(1).max(60), feature_code: z.string(), admin1: z.string().max(120).optional(), population: z.number().optional() })
export type FoundPlace = { name: string; region: string; cc: string; lat: number; lon: number; tz: string; people: number; /** An island, or a whole country that has to be narrowed down to its cities. */ kind: 'city' | 'island' | 'country' }

/** Cities, towns, islands and countries by name, in the language of the visitor. Data: GeoNames through Open-Meteo. */
export async function findPlaces(name: string, language: 'en' | 'es'): Promise<FoundPlace[]> {
  const r = await call<{ results?: unknown[] }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name.toLowerCase())}&count=10&language=${language}&format=json`, { provider: 'Open-Meteo', op: 'places', ttlMs: 7 * DAY })
  return (Array.isArray(r.results) ? r.results : []).flatMap((x) => {
    const p = Found.safeParse(x), code = p.data?.feature_code ?? '', kind = /^PPL/.test(code) ? 'city' as const : /^ISLS?$/.test(code) ? 'island' as const : /^PCL/.test(code) ? 'country' as const : null
    return p.success && kind ? [{ name: p.data.name, region: p.data.admin1 ?? '', cc: p.data.country_code, lat: p.data.latitude, lon: p.data.longitude, tz: p.data.timezone, people: p.data.population ?? 0, kind }] : []
  })
}

const Near = z.object({ query: z.object({ geosearch: z.array(z.object({ title: z.string(), dist: z.number() })) }) })
const Article = z.object({ query: z.object({ pages: z.record(z.string(), z.object({ title: z.string(), revisions: z.array(z.object({ timestamp: z.string(), slots: z.object({ main: z.object({ '*': z.string() }) }) })).optional() })) }) })
/** The guide of the nearest Wikivoyage article, or null when nobody has written one. Found by position, so the language of the name does not matter. */
export async function nearbyGuide(at: { lat: number; lon: number }) {
  const api = 'https://en.wikivoyage.org/w/api.php?format=json&action=query&', o = { provider: 'Wikivoyage', ttlMs: 7 * DAY }
  const near = Near.safeParse(await call(`${api}list=geosearch&gscoord=${at.lat}%7C${at.lon}&gsradius=10000&gslimit=1`, { ...o, op: 'nearest article' }))
  if (!near.success) throw new ProviderError('Wikivoyage', 'bad-response', 'No article list was returned')
  const title = near.data.query.geosearch[0]?.title
  if (!title) return null
  const got = Article.safeParse(await call(`${api}prop=revisions&rvprop=content%7Ctimestamp&rvslots=main&redirects=1&titles=${encodeURIComponent(title)}`, { ...o, op: 'article' })), page = got.success ? Object.values(got.data.query.pages)[0] : undefined
  if (!page?.revisions?.[0]) throw new ProviderError('Wikivoyage', 'bad-response', 'The article could not be read')
  // Sights count here too, because nothing else knows any for this city
  const items = chosen(listings(page.revisions[0].slots.main['*']).map((l) => ({ ...l, type: l.type === 'see' ? 'do' : l.type, page: page.title })), 'wv')
  return items.length ? { title: page.title, revised: page.revisions[0].timestamp.slice(0, 10), items } : null
}

/** The findCity tool of the agent: the three most likely cities, ready to be planned. */
export async function cityIds(args: unknown) {
  const a = z.object({ name: z.string().min(2).max(60) }).safeParse(args)
  if (!a.success) throw new PlanError('Invalid arguments: name')
  const list = await findPlaces(a.data.name, 'en').catch(() => { throw new PlanError('The city search did not answer') })
  return Promise.all(list.filter((p) => p.kind !== 'country').toSorted((x, y) => y.people - x.people).slice(0, 3).map(async (p) => ({
    cityId: await adopt(p, async (to) => (await route({ points: [p, to], mode: 'auto', avoidTolls: false, avoidFerries: false, profile: false })).legs.some((l: { hasFerry: boolean }) => l.hasFerry)), name: p.name, region: p.region, country: p.cc, people: p.people,
  })))
}
