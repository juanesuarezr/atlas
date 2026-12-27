import airportsJson from '../../data/airports.json' with { type: 'json' }
import citiesJson from '../../data/cities.json' with { type: 'json' }
import groundJson from '../../data/ground.json' with { type: 'json' }
import placesJson from '../../data/places.json' with { type: 'json' }
import ratesJson from '../../data/rates.json' with { type: 'json' }
import restaurantsJson from '../../data/restaurants.json' with { type: 'json' }
import { distanceKm, type LngLat } from './geo.ts'
import type { Airport, City, Place, Rates, Restaurant } from './types.ts'

export const cities = citiesJson as City[]
export const airports = airportsJson as Record<string, Airport>
export const places = placesJson as Place[]
export const restaurants = restaurantsJson as Restaurant[]
export const bundledRates = ratesJson as Rates
export type Ground = { minutes: number; km?: number; usd?: number; path?: LngLat[] }
const ground = groundJson as unknown as Record<string, Ground>

const cityById = new Map(cities.map((c) => [c.id, c]))
export const placeById = new Map(places.map((p) => [p.id, p]))
export const restaurantById = new Map(restaurants.map((r) => [r.id, r]))
export const findCity = (id: string) => cityById.get(id)
export function city(id: string): City {
  const c = cityById.get(id)
  if (!c) throw new Error(`Unknown city ${id}`)
  return c
}

const HUB_TZ: Record<string, string> = { PTY: 'America/Panama', DFW: 'America/Chicago', ATL: 'America/New_York', GRU: 'America/Sao_Paulo', FRA: 'Europe/Berlin', DOH: 'Asia/Qatar', HKG: 'Asia/Hong_Kong', ADD: 'Africa/Addis_Ababa' }
const tzByAirport = new Map(cities.flatMap((c) => c.airports.map((a) => [a, c.tz] as const)))
/** null when the airport is outside the bundled dataset (possible with live offers). */
export const airportTz = (code: string) => tzByAirport.get(code) ?? HUB_TZ[code] ?? null

/** The airport serving a city: its own first airport, or the nearest city airport on the same landmass. */
export function gateway(c: City): { code: string; km: number } {
  if (c.airports[0]) return { code: c.airports[0], km: distanceKm(c, airports[c.airports[0]]) }
  const [best] = cities.filter((o) => o.land === c.land).flatMap((o) => o.airports).map((code) => ({ code, km: distanceKm(c, airports[code]) })).sort((a, b) => a.km - b.km)
  return best
}

/** Bundled rail or road leg, in either direction. */
export function groundLeg(kind: 'rail' | 'road', a: string, b: string): Ground | null {
  const forward = ground[`${kind}:${a}:${b}`]
  if (forward) return forward
  const back = ground[`${kind}:${b}:${a}`]
  return back ? { ...back, path: back.path?.toReversed() } : null
}
