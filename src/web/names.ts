import { z } from 'zod'
import type { Trip } from '../domain/types.ts'
import { cities, places } from '../domain/world.ts'
import type { Lang } from './i18n.ts'

/** Spanish names by city id, only where they differ. */
export const CITY: Record<string, string> = { 'mexico-city': 'Ciudad de México', havana: 'La Habana', 'new-york': 'Nueva York', 'los-angeles': 'Los Ángeles', london: 'Londres', paris: 'París', seville: 'Sevilla', lisbon: 'Lisboa', porto: 'Oporto', rome: 'Roma', florence: 'Florencia', venice: 'Venecia', milan: 'Milán', zurich: 'Zúrich', lucerne: 'Lucerna', geneva: 'Ginebra', amsterdam: 'Ámsterdam', berlin: 'Berlín', munich: 'Múnich', vienna: 'Viena', prague: 'Praga', athens: 'Atenas', istanbul: 'Estambul', cairo: 'El Cairo', 'cape-town': 'Ciudad del Cabo', dubai: 'Dubái', tokyo: 'Tokio', kyoto: 'Kioto', seoul: 'Seúl', hanoi: 'Hanói', 'ho-chi-minh': 'Ciudad Ho Chi Minh', singapore: 'Singapur', sydney: 'Sídney', 'panama-city': 'Ciudad de Panamá', antigua: 'Antigua Guatemala', washington: 'Washington D. C.', 'new-orleans': 'Nueva Orleans', edinburgh: 'Edimburgo', dublin: 'Dublín', brussels: 'Bruselas', bruges: 'Brujas', copenhagen: 'Copenhague', stockholm: 'Estocolmo', reykjavik: 'Reikiavik', krakow: 'Cracovia', nice: 'Niza', naples: 'Nápoles', salzburg: 'Salzburgo', nairobi: 'Nairobi', zanzibar: 'Zanzíbar', amman: 'Amán', delhi: 'Delhi', mumbai: 'Bombay', kathmandu: 'Katmandú', 'da-nang': 'Da Nang y Hoi An', taipei: 'Taipéi', shanghai: 'Shanghái', beijing: 'Pekín' }
const up = (s = '') => s.charAt(0).toUpperCase() + s.slice(1)
const Names = z.record(z.string(), z.tuple([z.string(), z.string()]))
const own = new Map(cities.map((c) => [c.id, { name: c.name, description: undefined as string | undefined }]))
/** Names live in the data itself, so the map, the panels and the planning messages all change together. */
export async function localize(lang: Lang) {
  for (const c of cities) c.name = (lang === 'es' && CITY[c.id]) || own.get(c.id)!.name
  const [es] = await Promise.all([lang === 'es' ? fetch('/places.es.json').then(async (r) => Names.parse(await r.json())).catch(() => null) : null, import('../domain/catalog.ts')])
  for (const p of places) if (!own.has(p.id)) own.set(p.id, { name: p.name, description: p.description })
  for (const p of places) { const o = own.get(p.id)!; p.name = up(es?.[p.id]?.[0]) || o.name; p.description = es?.[p.id]?.[1] || o.description! }
}
/** The agent works on the server with the original names, so what it adds is renamed here. A title the traveller wrote stays. */
export const renamed = (t: Trip): Trip => ({ ...t, items: t.items.map((i) => (i.placeId && own.get(i.placeId)?.name === i.title ? { ...i, title: places.find((p) => p.id === i.placeId)!.name } : i)) })
