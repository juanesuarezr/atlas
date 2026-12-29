import { z } from 'zod'
import { budget } from './budget.ts'
import { greatCircle } from './geo.ts'
import { digits } from './money.ts'
import { demoSource, guessedTimes, hasPlace, invented } from './providers.ts'
import { instants, stopSchedule, uid } from './trip.ts'
import { SCHEMA_VERSION, Trip, type Rates } from './types.ts'
import { airports, cities, city, groundLeg } from './world.ts'

export const toJson = (t: Trip) => JSON.stringify({ app: 'atlas', schema: SCHEMA_VERSION, trip: t }, null, 2)

/** Upgrades by schema number, one step at a time. Version 1 is the first, so there is nothing to upgrade yet. */
const MIGRATIONS: Record<number, (raw: any) => any> = {}
export function migrate(raw: any): unknown {
  let t = raw
  while (t && typeof t === 'object' && MIGRATIONS[t.schema]) t = MIGRATIONS[t.schema](t)
  return withoutFiction(t)
}
/** Trips saved before estimates replaced the invented airlines and hotels keep their amounts and lose the made-up names. */
function withoutFiction(t: any): unknown {
  const stay = (s: any) => { const c = invented(s) && cities.find((x) => x.id === s.cityId); return c ? { ...s, name: s.kind === 'apartment' ? 'Apartment' : s.comfort <= 2 ? 'Simple stay' : s.comfort === 3 ? 'Comfortable stay' : 'Upscale stay', near: undefined, lat: c.lat, lon: c.lon, source: { ...demoSource(), retrievedAt: s.source?.retrievedAt } } : s }
  const flight = (f: any) => (invented(f) ? { ...f, bags: null, refundable: null, slices: f.slices?.map?.((s: any) => ({ ...s, segments: s.segments?.map?.((g: any) => ({ ...g, carrier: 'Estimated flight' })) })), source: { ...demoSource(), retrievedAt: f.source?.retrievedAt } } : f)
  if (!t || typeof t !== 'object' || !Array.isArray(t.stops)) return t
  try { return { ...t, stops: t.stops.map((s: any) => ({ ...s, stay: s.stay && stay(s.stay) })), flight: t.flight && flight(t.flight) } } catch { return t }
}
/** Validates everything and gives the copy fresh ids so an import can never overwrite a saved trip. */
export function fromJson(text: string): Trip {
  if (text.length > 5_000_000) throw new Error('The file is too large')
  let raw: any
  try { raw = JSON.parse(text) } catch { throw new Error('This is not a JSON file') }
  const inner = raw?.trip ?? raw
  if (inner?.schema > SCHEMA_VERSION) throw new Error('This file was made by a newer version of ATLAS')
  const r = Trip.safeParse(migrate(inner))
  if (!r.success) throw new Error(`This is not a valid ATLAS trip: ${z.prettifyError(r.error).split('\n').slice(0, 2).join(' ')}`)
  for (const s of r.data.stops) city(s.cityId)
  city(r.data.originId)
  const id = uid('trip')
  return { ...r.data, id, groupId: id }
}

/** Quotes, and defuses cells a spreadsheet would run as a formula. */
const cell = (v: string | number) => { const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v); return `"${s.replaceAll('"', '""')}"` }
export function toCsv(t: Trip, rates: Rates, text: (m: [string, Record<string, string | number>?]) => string): string {
  const b = budget(t, rates), dec = (a: number, c: string) => (a / 10 ** digits(c)).toFixed(digits(c))
  return [['Category', 'Description', 'Amount', 'Currency', 'Original amount', 'Original currency', 'Data', 'State', 'Paid'], ...b.lines.map((l) => [l.category, text(l.unknown ?? l.label), l.unknown && !l.money.amount ? '' : dec(l.money.amount, l.money.currency), l.money.currency, l.unknown && !l.money.amount ? '' : dec(l.original.amount, l.original.currency), l.original.currency, l.dataType, l.state, l.paid ? 'yes' : 'no']), ['contingency', `${t.contingencyPct}%`, dec(b.contingency.amount, b.currency), b.currency, '', '', 'estimated', 'estimated', 'no'], ['total', '', dec(b.total.amount, b.currency), b.currency, '', '', '', '', '']].map((r) => r.map(cell).join(',')).join('\r\n')
}

const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n')
const icsDate = (d: Date | string) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '')
const fold = (l: string) => { const b = new TextEncoder().encode(l); if (b.length <= 74) return l; const out: string[] = []; let cur = '', n = 0; for (const ch of l) { const w = new TextEncoder().encode(ch).length; if (n + w > 73) { out.push(cur); cur = ''; n = 0 } cur += ch; n += w } return [...out, cur].join('\r\n ') }
export function toIcs(t: Trip): string {
  const events: { uid: string; a: Date | string; b: Date | string; title: string; at?: string; note?: string }[] = []
  t.flight?.slices.forEach((s, i) => s.segments.forEach((g, k) => events.push({ uid: `flight-${i}-${k}`, a: g.depart, b: g.arrive, title: `Flight ${g.from} to ${g.to}${guessedTimes(t.flight) ? ' (estimated time, not booked)' : t.flight!.source.dataType === 'demo' ? ' (demo, not booked)' : ''}`, at: airports[g.from]?.name })))
  for (const s of stopSchedule(t)) for (const i of t.items) if (i.stopId === s.stop.id) { const [a, b] = instants(s, i); events.push({ uid: i.id, a, b, title: i.title, at: s.city.name, note: [i.status, i.notes].filter(Boolean).join('. ') }) }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ATLAS//Trip//EN', `X-WR-CALNAME:${icsText(t.name)}`, ...events.flatMap((e) => ['BEGIN:VEVENT', `UID:${e.uid}.${t.id}@atlas.local`, `DTSTAMP:${icsDate(t.updatedAt)}`, `DTSTART:${icsDate(e.a)}`, `DTEND:${icsDate(e.b)}`, `SUMMARY:${icsText(e.title)}`, ...(e.at ? [`LOCATION:${icsText(e.at)}`] : []), ...(e.note ? [`DESCRIPTION:${icsText(e.note)}`] : []), 'END:VEVENT']), 'END:VCALENDAR', ''].map(fold).join('\r\n')
}

export function toGeoJson(t: Trip) {
  const f: GeoJSON.Feature[] = []
  const pt = (o: { lat: number; lon: number }, properties: object) => f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [o.lon, o.lat] }, properties })
  for (const s of stopSchedule(t)) { pt(s.city, { kind: 'city', name: s.city.name, arrive: s.arrive, depart: s.depart }); if (hasPlace(s.stop.stay)) pt(s.stop.stay, { kind: 'stay', name: s.stop.stay.name, dataType: s.stop.stay.source.dataType }) }
  for (const i of t.items) if (i.lat !== undefined && i.lon !== undefined) pt({ lat: i.lat, lon: i.lon }, { kind: 'activity', name: i.title, category: i.category })
  t.flight?.slices.forEach((s) => s.segments.forEach((g) => { if (airports[g.from] && airports[g.to]) f.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: greatCircle(airports[g.from], airports[g.to]) }, properties: { kind: 'flight', from: g.from, to: g.to, schematic: true } }) }))
  t.legs.forEach((l, i) => { const a = t.stops[i].cityId, b = t.stops[i + 1].cityId, p = l.mode === 'train' ? groundLeg('rail', a, b)?.path : l.mode === 'drive' ? groundLeg('road', a, b)?.path : undefined; f.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: p ?? greatCircle(city(a), city(b), 32) }, properties: { kind: l.mode, km: l.km, schematic: !p } }) })
  return { type: 'FeatureCollection' as const, features: f }
}
