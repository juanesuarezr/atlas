import airportsJson from '../../data/airports.json' with { type: 'json' }
import citiesJson from '../../data/cities.json' with { type: 'json' }
import groundJson from '../../data/ground.json' with { type: 'json' }
import ratesJson from '../../data/rates.json' with { type: 'json' }
import { distanceKm, type LngLat } from './geo.ts'
import type { Airport, City, Place, Rates, Restaurant, Segment } from './types.ts'

export const cities = citiesJson as City[]
export const airports = airportsJson as Record<string, Airport>
/** Empty until catalog.ts is loaded. */
export const places: Place[] = []
export const restaurants: Restaurant[] = []
export const bundledRates = ratesJson as Rates
export type Ground = { minutes: number; km?: number; usd?: number; path?: LngLat[] }
const ground = groundJson as unknown as Record<string, Ground>

const cityById = new Map(cities.map((c) => [c.id, c]))
export const placeById = new Map<string, Place>()
export const restaurantById = new Map<string, Restaurant>()

// ---------------------------------------------------------------- any other city in the world
export type Spot = { name: string; cc: string; lat: number; lon: number; tz: string; /** Cities with the same value can be joined by road. */ land?: string }
const found = new Map<string, City>()
/** Cities outside the bundled ones that this trip, file or search has named. */
export const foundCities = () => [...found.values()]
/** The city whose prices and roads say most about a place: the nearest of its own country, or the nearest of all. */
export function nearestCity(p: Pick<Spot, 'cc' | 'lat' | 'lon'>, list: City[] = cities): City {
  const near = (l: City[]) => l.reduce((a, b) => (distanceKm(p, b) < distanceKm(p, a) ? b : a)), home = list.filter((c) => c.cc === p.cc)
  return near(home.length ? home : list)
}
/** Everything ATLAS knows about such a city travels inside its id, so trips, files and links need no registry anywhere. */
export const spotId = (p: Spot) => ['geo', p.name.replaceAll('|', ' ').slice(0, 60), p.cc, +p.lat.toFixed(3), +p.lon.toFixed(3), p.tz, p.land ?? `own${Math.round(p.lat * 10)}.${Math.round(p.lon * 10)}`].join('|')
export const isSpot = (id: string) => id.startsWith('geo|')
function decode(id: string): City | undefined {
  const known = found.get(id)
  if (known) return known
  const [kind, name, cc, a, b, tz, land, ...rest] = id.split('|'), lat = Number(a), lon = Number(b)
  if (kind !== 'geo' || rest.length || !name?.trim() || name.length > 60 || !/^[A-Z]{2}$/.test(cc ?? '') || !a || !b || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || !/^[\w.-]{1,24}$/.test(land ?? '')) return undefined
  try { new Intl.DateTimeFormat('en', { timeZone: tz }) } catch { return undefined }
  if (!tz) return undefined
  const like = nearestCity({ cc, lat, lon }), c: City = { id, name, cc, lat, lon, tz, airports: [], land, tags: [], nights: 2, nightly: like.nightly, food: like.food, transit: like.transit, climate: [], like: like.id }
  // A public server reads ids from strangers, so the memory of them is bounded
  if (found.size > 400) found.delete(found.keys().next().value!)
  found.set(id, c)
  return c
}
export const findCity = (id: string) => cityById.get(id) ?? decode(id)
export function city(id: string): City {
  const c = findCity(id)
  if (!c) throw new Error(`Unknown city ${id}`)
  return c
}

/** null when the airport is outside the bundled dataset (possible with live offers). */
export const airportTz = (code: string) => airports[code]?.tz ?? null
/** Airports of the bundled cities, the ones worth showing on the globe. */
export const mainAirports = new Set(cities.flatMap((c) => c.airports))
/** The zone to show a flight time in: the airport's own, or the offset that came with the offer. */
export const departZone = (g: Segment) => airportTz(g.from) ?? g.fromTz ?? 'UTC'
export const arriveZone = (g: Segment) => airportTz(g.to) ?? g.toTz ?? 'UTC'

/** The airport serving a city: its own first airport, the nearest on the same landmass, or the nearest of all for a city found by name. */
export function gateway(c: City): { code: string; km: number } {
  if (c.airports[0]) return { code: c.airports[0], km: distanceKm(c, airports[c.airports[0]]) }
  if (c.like) { const [code, km] = Object.entries(airports).map(([k, a]) => [k, distanceKm(c, a)] as const).reduce((a, b) => (b[1] < a[1] ? b : a)); return { code, km } }
  const [best] = cities.filter((o) => o.land === c.land).flatMap((o) => o.airports).map((code) => ({ code, km: distanceKm(c, airports[code]) })).sort((a, b) => a.km - b.km)
  return best
}

/** Airports a traveller could use for a city, nearest first. */
export const airportsNear = (c: City, km = 160) => Object.entries(airports).map(([code, a]) => ({ code, name: a.name, km: Math.round(distanceKm(c, a)) })).filter((a) => a.km <= km).sort((a, b) => a.km - b.km)

/** Bundled rail, road or ferry leg, in either direction. */
export function groundLeg(kind: 'rail' | 'road' | 'ferry', a: string, b: string): Ground | null {
  const forward = ground[`${kind}:${a}:${b}`]
  if (forward) return forward
  const back = ground[`${kind}:${b}:${a}`]
  return back ? { ...back, path: back.path?.toReversed() } : null
}

// Wikidata has no photographed sight for these two
const photos = new Map<string, Pick<Place, 'name' | 'image' | 'rank'>>([
  ['punta-cana', { name: 'Playa Bávaro', rank: 0, image: { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Playa_Bavaro_Punta_Cana_-_01.jpg/960px-Playa_Bavaro_Punta_Cana_-_01.jpg', page: 'https://commons.wikimedia.org/wiki/File:Playa_Bavaro_Punta_Cana_-_01.jpg', license: 'CC BY-SA 4.0', artist: 'Oleg Yunakov' } }],
  ['san-andres', { name: 'San Andrés', rank: 0, image: { url: 'https://upload.wikimedia.org/wikipedia/commons/5/55/Sanandresbeach.jpg', page: 'https://commons.wikimedia.org/wiki/File:Sanandresbeach.jpg', license: 'Public domain', artist: 'Dsvargas' } }],
])
/** The best-known photographed place stands for its city. */
export const cityPhoto = (id: string) => photos.get(id)
/** Called once by catalog.ts. */
export function stock(seen: Place[], eaten: Restaurant[]) {
  for (const p of seen) { places.push(p); placeById.set(p.id, p); if (p.image && (photos.get(p.cityId)?.rank ?? -1) < p.rank) photos.set(p.cityId, p) }
  for (const r of eaten) { restaurants.push(r); restaurantById.set(r.id, r) }
}

/** Turns a place found by name into a city ATLAS can plan. `sea` says whether driving to a known city needs a ferry, which decides if buses and cars are offered. */
export async function adopt(p: Omit<Spot, 'land'>, sea: (to: City) => Promise<boolean>): Promise<string> {
  const near = [...cities, ...found.values()].reduce((a, b) => (distanceKm(p, b) < distanceKm(p, a) ? b : a)), km = distanceKm(p, near)
  if (km < 3) return near.id
  // shortcut: beyond 900 km no road is looked for, so two far cities on one landmass only get flights. Raise it if someone drives that far
  const land = km > 900 ? undefined : await sea(near).then((ferry) => (ferry ? undefined : near.land), () => (near.cc === p.cc && km < 150 ? near.land : undefined))
  const id = spotId({ ...p, land })
  if (!findCity(id)) throw new Error('This place cannot be used')
  return id
}
