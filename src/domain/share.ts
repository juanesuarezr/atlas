// A trip inside its own link. The part after # never leaves the browser, so nothing is stored on a server.
import { fromJson } from './export.ts'
import { itemFrom } from './trip.ts'
import type { Item, Trip } from './types.ts'
import { placeById, restaurantById } from './world.ts'

const MAX_LINK = 60_000, MAX_JSON = 1_000_000
const place = (id?: string) => (id ? placeById.get(id) ?? restaurantById.get(id) : undefined)

/** Only the plan: no names, notes, expenses, payments, access needs or links. Runs on both ends, because anyone can write a link by hand. */
export function forSharing(t: Trip): Trip {
  let adults = 0, children = 0
  const plan: Trip = {
    ...t, travelers: t.travelers.map((p) => ({ ...p, name: p.type === 'adult' ? `Traveller ${++adults}` : `Child ${++children}` })), stepFree: false, flightLocked: false, expenses: [], paid: [], rejected: [], rationale: undefined,
    stops: t.stops.map((s) => ({ ...s, locked: false })), legs: t.legs.map((l) => ({ ...l, locked: false })), items: t.items.map((i) => ({ ...i, notes: '', status: 'planned', locked: false })),
  }
  // A price that was live for the sender is a snapshot for whoever opens the link
  return JSON.parse(JSON.stringify(plan, (k, v) => (k === 'bookingUrl' || k === 'sourceUrl' || k === 'url' ? undefined : k === 'dataType' && v === 'live' ? 'cached' : v)))
}

/** Places that come with ATLAS travel as five values instead of a whole record, which halves the link. */
function pack(t: Trip) {
  const same = (i: Item) => { const p = place(i.placeId); return p && JSON.stringify({ ...itemFrom(p, i.stopId, i.day, i.start), id: '', minutes: 0 }) === JSON.stringify({ ...itemFrom(p, i.stopId, i.day, i.start), ...i, id: '', minutes: 0 }) }
  return { ...t, items: t.items.map((i) => (same(i) ? [t.stops.findIndex((s) => s.id === i.stopId), i.day, i.start, i.minutes, i.placeId] : i)) }
}
const unpack = (raw: any) => ({ ...raw, items: raw?.items?.map?.((i: any) => { const p = Array.isArray(i) && place(i[4]); return p ? { ...itemFrom(p, raw.stops?.[i[0]]?.id, i[1], i[2]), minutes: i[3] } : i }) })

export async function toLink(t: Trip): Promise<string> {
  const bytes = new Uint8Array(await new Response(new Blob([JSON.stringify(pack(forSharing(t)))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  const text = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  if (text.length > MAX_LINK) throw new Error('This trip is too long for a link. Export it as a file instead.')
  return text
}

export async function fromLink(text: string): Promise<Trip> {
  const broken = new Error('This link is incomplete or damaged. Ask for it again.')
  if (!/^[\w-]+$/.test(text) || text.length > MAX_LINK) throw broken
  let json = ''
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
    // Counted while it grows: a few bytes can unpack into gigabytes
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream()).getReader()
    for (let r = await reader.read(); !r.done; r = await reader.read()) { json += r.value; if (json.length > MAX_JSON) { void reader.cancel(); throw broken } }
    return forSharing(fromJson(JSON.stringify(unpack(JSON.parse(json)))))
  } catch { throw broken }
}
