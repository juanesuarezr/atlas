import { z } from 'zod'
import { budget } from './budget.ts'

import { convert, digits, major } from './money.ts'
import { addDays, clock, local, span } from './time.ts'
import { explain, metrics, optimizeDay, optimizeTrip, planStop, appeal, settle, type Alternative } from './optimize.ts'
import { createTrip, explore, findCities, parseRequest, plain, REGIONS } from './planner.ts'
import { connections, demoStays, invented, rank, RANKINGS, totalMinutes } from './providers.ts'
import { addStop, approxHop, conflicts, dayItems, delay, fitNights, flightTerms, freeSlot, itemFrom, itemFromChoice, legOptions, LockedError, moveStop, patchItem, patchStop, pickStay, PlanError, quoteFlights, releg, removeItem, removeStop, setLeg, stopSchedule, swapDays, uid } from './trip.ts'
import { Cabin, INTERESTS, Mode, Choice, type FlightOffer, type Item, type Money, type Msg, type Rates, type Trip } from './types.ts'
import { airportsNear, cities, city, findCity, placeById, places, restaurantById, restaurants } from './world.ts'

export const MODES = ['explore', 'plan', 'compare', 'budget', 'travel'] as const
export type AppMode = (typeof MODES)[number]
export const LAYERS = ['airports', 'attractions', 'stays', 'restaurants', 'terrain', 'buildings', 'transit', 'night', 'alternatives', 'graticule', 'rain', 'ferries', 'cycling'] as const
export type LayerId = (typeof LAYERS)[number]

export const UiAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('focusMap'), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), zoom: z.number().min(0).max(18), label: z.string().max(120).optional() }),
  z.object({ type: z.literal('fitTrip') }),
  z.object({ type: z.literal('highlightRoute'), target: z.string().max(20) }),
  z.object({ type: z.literal('selectMapLayer'), layer: z.enum(LAYERS), visible: z.boolean() }),
  z.object({ type: z.literal('openView'), mode: z.enum(MODES), panel: z.enum(['overview', 'flights', 'stay', 'day', 'prepare', 'road']).optional(), stopId: z.string().max(80).optional() }),
])
export type UiAction = z.infer<typeof UiAction>

export type Ctx = { trip: Trip | null; saved: Trip[]; rates: Rates; actor: 'user' | 'agent'; offers?: FlightOffer[]; alternatives?: Alternative[]; now?: Date }
export type Outcome = { trip?: Trip; result: unknown; ui?: UiAction }
type Command = { kind: 'read' | 'edit' | 'ui'; description: string; args: z.ZodObject; run: (ctx: Ctx, args: any) => Outcome }
const define = <S extends z.ZodObject>(kind: Command['kind'], description: string, args: S, run: (ctx: Ctx, args: z.infer<S>) => Outcome): Command => ({ kind, description, args: args.strict(), run })

const cityId = z.string().max(160).describe('City id such as "tokyo", or the id that findCity returned')
const stopId = z.string().max(80).describe('Stop id from getTripState')
const itemId = z.string().max(80).describe('Activity id from getTripState')
const minutes = z.number().int().min(0).max(1439).describe('Minutes after local midnight')
const day = z.number().int().min(0).max(120).describe('Day within the stop, 0 is the arrival day')

const need = (ctx: Ctx): Trip => { if (!ctx.trip) throw new PlanError('There is no open trip'); return ctx.trip }
const stopOf = (t: Trip, id: string) => { const s = t.stops.find((x) => x.id === id); if (!s) throw new PlanError('Stop not found'); return s }
const guard = (ctx: Ctx, i?: Item) => { if (ctx.actor === 'agent' && i && (i.locked || i.status === 'confirmed')) throw new LockedError(`${i.title} is ${i.locked ? 'locked' : 'a confirmed booking'} and only the traveller can change it`) }
const itemOf = (ctx: Ctx, id: string) => { const i = need(ctx).items.find((x) => x.id === id); if (!i) throw new PlanError('Activity not found'); guard(ctx, i); return i }
export const cash = (m: Money) => `${(m.amount / 10 ** digits(m.currency)).toFixed(0)} ${m.currency}`
const text = (m: Msg, currency: string) => m[0].replace(/\{(\w+)\}/g, (_, k) => (k.startsWith('money') ? cash({ amount: Number(m[1]?.[k] ?? 0), currency }) : String(m[1]?.[k] ?? '')))

export const flightSummary = (o: FlightOffer) => ({ id: o.id, price: o.price, dataType: o.source.dataType, provider: o.source.provider, hours: +(totalMinutes(o) / 60).toFixed(1), connections: connections(o), selfTransfer: o.selfTransfer, bags: o.bags, route: o.slices.map((s) => [s.segments[0].from, ...s.segments.map((g) => g.to)].join('-')) })
export function tripState(t: Trip) {
  return {
    name: t.name, origin: t.originId, start: t.start, days: t.days, travelers: t.travelers.length, budget: cash(t.budget), budgetIsStrict: t.budgetStrict, interests: t.interests, flight: t.flight && { ...flightSummary(t.flight), locked: t.flightLocked },
    stops: stopSchedule(t).map((s, i) => ({
      stopId: s.stop.id, city: s.city.id, arrive: s.arrive, depart: s.depart, nights: s.nights, locked: s.stop.locked, stay: s.stop.stay && { name: s.stop.stay.name, nightly: cash(s.stop.stay.nightly) },
      onward: t.legs[i] && { mode: t.legs[i].mode, time: span(t.legs[i].minutes) }, activities: t.items.filter((x) => x.stopId === s.stop.id).sort((a, b) => a.day - b.day || a.start - b.start).map((x) => ({ itemId: x.id, title: x.title, day: x.day, start: clock(x.start), minutes: x.minutes, locked: x.locked, status: x.status })),
    })),
    rejected: t.rejected.map((id) => placeById.get(id)?.name ?? restaurantById.get(id)?.name).filter(Boolean),
  }
}

/** What changed between two versions of a trip, in plain language. */
export function diffTrips(a: Trip, b: Trip, rates: Rates): Msg[] {
  const out: Msg[] = []
  const name = (id: string) => city(id).name
  // What it costs comes first: a long list is folded, and nobody should approve without seeing this
  const ma = metrics(a, rates), mb = metrics(b, rates), hours = Math.round((mb.minutes - ma.minutes) / 60), left = mb.conflicts - ma.conflicts
  const old = conflicts(b).filter((c) => c.id.startsWith('price-') && !conflicts(a).some((x) => x.id === c.id)).length
  if (a.budget.currency === b.budget.currency && ma.total !== mb.total) out.push(['Estimated total goes from {money} to {money2}', { money: `${ma.total}`, money2: `${mb.total}` }])
  if (hours) out.push([hours < 0 ? '{n}h less in transit' : '{n}h more in transit', { n: Math.abs(hours) }])
  if (left > 0) out.push(['{n} plans no longer fit and need attention', { n: left }])
  if (old) out.push([old === 1 ? '1 of your prices needs checking again' : '{n} of your prices need checking again', { n: old }])
  for (const s of b.stops) { const o = a.stops.find((x) => x.id === s.id); if (!o) out.push(['Adds {city}, {n} nights', { city: name(s.cityId), n: s.nights }]); else { if (o.nights !== s.nights) out.push(['{city}: {a} nights becomes {b}', { city: name(s.cityId), a: o.nights, b: s.nights }]); if (o.stay?.id !== s.stay?.id) out.push([invented(s.stay) ? '{city}: {name}' : '{city}: stay at {name}', { city: name(s.cityId), name: s.stay?.name ?? '?' }]) } }
  for (const s of a.stops) if (!b.stops.some((x) => x.id === s.id)) out.push(['Removes {city}', { city: name(s.cityId) }])
  const shared = (t: Trip, o: Trip) => t.stops.filter((s) => o.stops.some((x) => x.id === s.id)).map((s) => s.id).join()
  if (shared(a, b) !== shared(b, a)) out.push(['New order: {order}', { order: b.stops.map((s) => name(s.cityId)).join(' → ') }])
  if (a.flight?.id !== b.flight?.id) out.push(b.flight ? ['Changes the flight to {route}', { route: b.flight.slices.map((s) => [s.segments[0].from, ...s.segments.map((g) => g.to)].join(' ')).join(' / ') }] : ['Removes the flight'])
  else for (const [i, s] of (b.flight?.slices ?? []).entries()) { const g = s.segments.at(-1)!, tz = i ? city(b.originId).tz : b.stops[0] && city(b.stops[0].cityId).tz, at = tz && local(g.arrive, tz); if (at && g.arrive !== a.flight!.slices[i]?.segments.at(-1)!.arrive) out.push(['The flight to {to} lands on {d} at {time}', { to: g.to, d: at.date, time: clock(at.minutes) }]) }
  for (const i of b.items) { const o = a.items.find((x) => x.id === i.id); if (!o) out.push(['Adds {item}', { item: i.title }]); else if (o.day !== i.day || o.start !== i.start) out.push(['Moves {item} to day {d}, {time}', { item: i.title, d: i.day + 1, time: clock(i.start) }]) }
  for (const i of a.items) if (!b.items.some((x) => x.id === i.id)) out.push(['Removes {item}', { item: i.title }])
  if (a.travelers.length !== b.travelers.length) out.push(['Travellers: from {a} to {b}', { a: a.travelers.length, b: b.travelers.length }])
  if (a.start !== b.start || a.days !== b.days) out.push(['Dates: {start}, {n} days', { start: b.start, n: b.days }])
  if (a.budget.currency === b.budget.currency && a.budget.amount !== b.budget.amount) out.push(['Budget goes from {money} to {money2}', { money: `${a.budget.amount}`, money2: `${b.budget.amount}` }])
  for (const [i, l] of b.legs.entries()) { const o = a.legs[a.stops.findIndex((s, k) => s.id === b.stops[i].id && a.stops[k + 1]?.id === b.stops[i + 1].id)]; if (o && o.mode === l.mode && o.minutes !== l.minutes) out.push([l.minutes > o.minutes ? '{a} to {b}: {x} longer' : '{a} to {b}: {x} shorter', { a: name(b.stops[i].cityId), b: name(b.stops[i + 1].cityId), x: span(Math.abs(l.minutes - o.minutes)) }]); else if (o && o.mode !== l.mode) out.push(['{a} to {b}: by {name}', { a: name(b.stops[i].cityId), b: name(b.stops[i + 1].cityId), name: { train: 'train', bus: 'bus', drive: 'car', flight: 'plane', ferry: 'ferry' }[l.mode] }]) }
  return out
}

const constraints = z.object({
  budget: z.number().positive().max(1e12).optional().describe('New total in whole units of the trip currency: 4000 means $4,000'), strict: z.boolean().optional(), days: z.number().int().min(1).max(180).optional(), start: z.iso.date().optional(), travelers: z.number().int().min(1).max(12).optional(),
  interests: z.array(z.enum(INTERESTS)).optional(), stepFree: z.boolean().optional(), cabin: Cabin.optional(), returnHome: z.boolean().optional().describe('false for a one-way trip'), foodLevel: z.number().int().min(50).max(300).optional().describe('Daily food allowance in percent of the city average'), contingencyPct: z.number().int().min(0).max(50).optional(), originId: cityId.optional(),
  prefer: z.enum(['train', 'bus', 'ferry', 'any']).optional().describe('Preferred way between cities, used wherever it exists'),
  stays: z.enum(['simple', 'comfortable', 'upscale']).optional().describe('Level of the estimated stays. Places the traveller chose are kept'),
  airport: z.object({ cityId, code: z.string().regex(/^[A-Z]{3}$/) }).optional().describe('Use another airport for one city'),
})
/** Keeps the fare family the traveller had chosen when dates, party or cities change. */
export function requote(t: Trip): Trip {
  if (t.flightLocked) throw new LockedError('The flight is locked')
  const offers = quoteFlights(t), family = t.flight?.id.match(/direct|fast|balanced|cheap|self/)?.[0]
  const flight = offers.find((o) => family && o.id.includes(family)) ?? rank(offers, 'best', t.travelers.length)[0] ?? null
  return fitNights({ ...t, flight })
}

export const COMMANDS = {
  // --- read
  getTripState: define('read', 'Current trip: dates, stops, activities with ids, locks, flight.', z.object({}), (c) => ({ result: tripState(need(c)) })),
  getTripBudget: define('read', 'Estimated budget by category, with unknown costs.', z.object({}), (c) => { const t = need(c), b = budget(t, c.rates); return { result: { total: cash(b.total), remaining: cash(b.remaining), perPerson: cash(b.perPerson), byCategory: b.byCategory.map(([k, m]) => [k, cash(m)]), partAlreadyQuoted: cash(b.real), missing: b.unknowns.map((m) => text(m, t.budget.currency)) } } }),
  searchDestinations: define('read', 'Ranks destinations by budget, interests, region and month using estimated fares.', z.object({ region: z.enum(Object.keys(REGIONS) as [string]).optional(), interests: z.array(z.enum(INTERESTS)).default([]), days: z.number().int().min(2).max(120).default(10), start: z.iso.date().optional(), maxFlightHours: z.number().positive().optional(), warm: z.boolean().optional() }), (c, a) => {
    const t = c.trip
    return { result: explore({ ...a, originId: t?.originId ?? 'bogota', start: a.start ?? t?.start ?? addDays((c.now ?? new Date()).toISOString().slice(0, 10), 75), travelers: t?.travelers.length ?? 1, children: 0, budget: t?.budget ?? null }, c.rates).slice(0, 8).map((x) => ({ city: x.city.id, estimatedTotal: cash(x.total), flightHours: Math.round(x.hours), typicalHighC: x.hi, dataType: 'estimated' })) }
  }),
  searchFlights: define('read', 'Flight offers for the current trip dates. Returns ids for selectFlight.', z.object({ by: z.enum(RANKINGS).default('best') }), (c, a) => { const t = need(c); return { result: rank(c.offers ?? quoteFlights(t), a.by, t.travelers.length).map(flightSummary) } }),
  refreshFlightOffer: define('read', 'Checks whether the chosen flight is still offered at the same price.', z.object({}), (c) => { const t = need(c), o = (c.offers ?? quoteFlights(t)).find((x) => x.id === t.flight?.id); return { result: o ? { available: true, price: o.price, changed: o.price.amount !== t.flight!.price.amount } : { available: false } } }),
  searchAccommodation: define('read', 'Price levels for staying in a stop, cheapest first. ATLAS estimates, not real properties.', z.object({ stopId }), (c, a) => ({ result: demoStays(city(stopOf(need(c), a.stopId).cityId)).toSorted((x, y) => x.nightly.amount - y.nightly.amount).map((s) => ({ stayId: s.id, name: s.name, kind: s.kind, nightly: cash(s.nightly), near: s.near, dataType: 'estimated' })) })),
  searchAttractions: define('read', 'Real attractions in a city (Wikidata, OpenStreetMap), best match first.', z.object({ cityId, category: z.string().max(30).optional() }), (c, a) => ({ result: places.filter((p) => p.cityId === a.cityId && (!a.category || p.category === a.category)).sort((x, y) => appeal(y, c.trip?.interests ?? []) - appeal(x, c.trip?.interests ?? [])).slice(0, 14).map((p) => ({ placeId: p.id, name: p.name, category: p.category, hours: p.hours ?? 'unknown' })) })),
  searchRestaurants: define('read', 'Real restaurants in a city (OpenStreetMap). Table availability is not known.', z.object({ cityId, cuisine: z.string().max(30).optional(), diet: z.enum(['vegetarian', 'vegan', 'gluten_free', 'halal', 'kosher']).optional() }), (_, a) => ({ result: restaurants.filter((r) => r.cityId === a.cityId && (!a.cuisine || r.cuisine.some((x) => x.includes(a.cuisine!.toLowerCase()))) && (!a.diet || r.diet.includes(a.diet))).slice(0, 14).map((r) => ({ placeId: r.id, name: r.name, cuisine: r.cuisine, hours: r.hours })) })),
  findCity: define('read', 'Looks up a city that searchDestinations does not have, anywhere in the world. Returns ids usable as cityId.', z.object({ name: z.string().min(2).max(60) }), () => { throw new PlanError('Searching for other cities is not available here') }),
  calculateRoute: define('read', 'Distance and time between two cities by the default mode.', z.object({ from: cityId, to: cityId }), (c, a) => ({ result: legOptions(a.from, a.to, c.trip?.start ?? '2027-03-01').map((l) => ({ mode: l.mode, time: span(l.minutes), km: l.km, price: cash(l.price), dataType: l.source.dataType }))[0] ?? { error: 'No plausible connection' } })),
  compareTransportation: define('read', 'All ground and air options between two cities.', z.object({ from: cityId, to: cityId }), (c, a) => ({ result: legOptions(a.from, a.to, c.trip?.start ?? '2027-03-01').map((l) => ({ mode: l.mode, time: span(l.minutes), km: l.km, price: cash(l.price), per: l.perPerson ? 'person' : 'vehicle', transfers: l.transfers, dataType: l.source.dataType })) })),
  calculateTravelTime: define('read', 'Approximate local travel time between two places in the same city.', z.object({ fromPlaceId: z.string().max(80), toPlaceId: z.string().max(80) }), (_, a) => {
    const p = (id: string) => placeById.get(id) ?? restaurantById.get(id), x = p(a.fromPlaceId), y = p(a.toPlaceId)
    if (!x || !y) throw new PlanError('Place not found')
    const h = approxHop(x, y, city(x.cityId)); return { result: { mode: h.mode, minutes: h.minutes, km: +h.km.toFixed(1), basis: 'approximation from distance, not a measured route' } }
  }),
  checkScheduleConflicts: define('read', 'Problems in the itinerary, each with a possible fix.', z.object({}), (c) => ({ result: conflicts(need(c)).map((x) => ({ severity: x.severity, problem: text(x.msg, need(c).budget.currency), itemId: x.itemId, fix: x.fix && { tool: x.fix.command, args: x.fix.args } })) })),
  checkBudgetConstraints: define('read', 'Whether the estimate fits the budget.', z.object({}), (c) => { const t = need(c), b = budget(t, c.rates); return { result: { budget: cash(t.budget), strict: t.budgetStrict, estimated: cash(b.total), remaining: cash(b.remaining), fits: b.remaining.amount < 0 ? false : b.unknowns.length ? 'only without the costs listed in notCounted' : true, notCounted: b.unknowns.map((m) => text(m, t.budget.currency)) } } }),
  optimizeItinerary: define('read', 'Runs the deterministic optimizer. Returns alternatives; use createTripAlternative to propose one.', z.object({}), (c) => { const t = need(c), cur = t.budget.currency, r = optimizeTrip(t, c.rates); c.alternatives = r.alternatives; return { result: { status: r.status, reason: r.reason && text(r.reason, cur), alternatives: r.alternatives.map((x) => ({ strategy: x.strategy, total: cash({ amount: x.metrics.total, currency: cur }), transitHours: Math.round(x.metrics.minutes / 60), why: x.why.map((m) => text(m, cur)) })), relax: r.relax.map((x) => text(x.msg, cur)) } } }),
  compareTripAlternatives: define('read', 'Metrics for the current trip next to saved scenarios.', z.object({}), (c) => { const t = need(c); return { result: [t, ...c.saved.filter((x) => x.groupId === t.groupId && x.id !== t.id)].slice(0, 6).map((x) => { const m = metrics(x, c.rates); return { name: x.name, total: cash({ amount: m.total, currency: x.budget.currency }), transitHours: Math.round(m.minutes / 60), connections: m.connections, freeHours: m.freeHours } }) } }),

  // --- edit
  createTrip: define('edit', 'Starts a new trip from a plain description.', z.object({ request: z.string().min(3).max(1000) }), (c, a) => { const p = parseRequest(a.request, c.now); if (!p.cityIds.length) throw new PlanError('Name at least one city or country'); const t = createTrip(p, c.rates); const s = tripState(t); return { trip: t, result: { ...s, stops: s.stops.map((x) => ({ ...x, activities: x.activities.length })), estimatedTotal: cash(budget(t, c.rates).total), notUsedFromRequest: p.unread } } }),
  addDestination: define('edit', 'Adds a city to the trip and rebalances nights.', z.object({ cityId, nights: z.number().int().min(1).max(60).optional(), position: z.number().int().min(0).max(12).optional() }), (c, a) => {
    if (!findCity(a.cityId)) throw new PlanError(`Unknown city. Known: ${cities.map((x) => x.id).join(', ')}`)
    const t = need(c)
    const next = addStop(t, a.cityId, a.nights, a.position ?? t.stops.length)
    return { trip: settle(t.flightLocked ? fitNights(next) : requote(next)), result: 'Added' }
  }),
  removeDestination: define('edit', 'Removes a stop and its activities.', z.object({ stopId }), (c, a) => { const t = need(c); t.items.filter((i) => i.stopId === a.stopId).forEach((i) => guard(c, i)); const next = removeStop(t, a.stopId); return { trip: !next.stops.length || t.flightLocked ? { ...next, flight: next.stops.length ? next.flight : null } : requote(next), result: 'Removed' } }),
  moveDestination: define('edit', 'Moves a stop to another position in the route.', z.object({ stopId, position: z.number().int().min(0).max(12) }), (c, a) => { const t = need(c), next = moveStop(t, a.stopId, a.position); return { trip: t.flightLocked ? next : requote(next), result: 'Moved' } }),
  setNights: define('edit', 'Changes the nights of one stop. Other stops are not touched.', z.object({ stopId, nights: z.number().int().min(1).max(120) }), (c, a) => ({ trip: patchStop(need(c), a.stopId, { nights: a.nights }), result: 'Changed' })),
  selectFlight: define('edit', 'Chooses a flight offer by id.', z.object({ offerId: z.string().max(200) }), (c, a) => { const t = need(c); if (t.flightLocked) throw new LockedError('The flight is locked'); const o = (c.offers ?? []).concat(quoteFlights(t)).find((x) => x.id === a.offerId); if (!o) throw new PlanError('That offer is no longer available. Search again.'); const next = { ...t, flight: invented(o) ? o : { ...o, quoted: flightTerms(t) } }; try { return { trip: fitNights(next), result: 'Selected' } } catch { return { trip: next, result: 'Selected, but nights need attention' } } }),
  selectStay: define('edit', 'Chooses where to stay in a stop.', z.object({ stopId, stayId: z.string().max(160) }), (c, a) => { const t = need(c), s = demoStays(city(stopOf(t, a.stopId).cityId)).find((x) => x.id === a.stayId); if (!s) throw new PlanError('Property not found'); return { trip: patchStop(t, a.stopId, { stay: s }), result: 'Selected' } }),
  setTransport: define('edit', 'Changes how to travel from one stop to the next.', z.object({ stopId, mode: Mode }), (c, a) => {
    const t = need(c), i = t.stops.findIndex((s) => s.id === a.stopId)
    if (!t.legs[i]) throw new PlanError('There is no onward connection from that stop')
    if (t.legs[i].locked) throw new LockedError('This connection is locked')
    const l = legOptions(t.stops[i].cityId, t.stops[i + 1].cityId, t.start).find((x) => x.mode === a.mode)
    if (!l) throw new PlanError(`No ${a.mode} option between these cities`)
    return { trip: setLeg(t, i, { ...l, departMin: t.legs[i].departMin }), result: 'Changed' }
  }),
  addActivity: define('edit', 'Adds a place or restaurant. Finds a free, open slot when day or start are omitted.', z.object({ placeId: z.string().max(80), day: day.optional(), start: minutes.optional() }), (c, a) => {
    const t = need(c), p = placeById.get(a.placeId) ?? restaurantById.get(a.placeId), s = p && t.stops.find((x) => x.cityId === p.cityId)
    if (!p || !s) throw new PlanError(p ? `${city(p.cityId).name} is not part of this trip` : 'Place not found')
    const draft = itemFrom(p, s.id, a.day ?? 0, a.start ?? 0)
    const at = a.day !== undefined && a.start !== undefined ? { day: a.day, start: a.start } : freeSlot(t, s.id, draft, { day: a.day, start: a.start })
    if (!at) throw new PlanError(`No free slot fits ${p.name} in ${city(p.cityId).name}`)
    return { trip: { ...t, items: [...t.items, { ...draft, ...at }], updatedAt: new Date().toISOString() }, result: { itemId: draft.id, day: at.day, start: clock(at.start) } }
  }),
  addChoice: define('edit', 'Adds a listing or tour found outside the bundled places. Finds a free slot.', Choice, (c, a) => {
    const t = need(c), s = t.stops.find((x) => x.cityId === a.cityId)
    if (!findCity(a.cityId) || !s) throw new PlanError(findCity(a.cityId) ? `${city(a.cityId).name} is not part of this trip` : 'Unknown city')
    const draft = itemFromChoice(a, s.id), at = freeSlot(t, s.id, draft)
    if (!at) throw new PlanError(`No free slot fits ${a.title} in ${city(a.cityId).name}`)
    return { trip: { ...t, items: [...t.items, { ...draft, ...at }], updatedAt: new Date().toISOString() }, result: { itemId: draft.id, day: at.day, start: clock(at.start) } }
  }),
  moveActivity: define('edit', 'Moves an activity to a day and time.', z.object({ itemId, day, start: minutes }), (c, a) => { itemOf(c, a.itemId); return { trip: patchItem(need(c), a.itemId, { day: a.day, start: a.start }), result: 'Moved' } }),
  rescheduleActivity: define('edit', 'Moves an activity to the first slot that works.', z.object({ itemId }), (c, a) => { const t = need(c), i = itemOf(c, a.itemId), at = freeSlot(t, i.stopId, i); if (!at) throw new PlanError(`No free slot fits ${i.title}`); return { trip: patchItem(t, i.id, at), result: at } }),
  removeActivity: define('edit', 'Removes an activity and remembers it as rejected.', z.object({ itemId }), (c, a) => { itemOf(c, a.itemId); return { trip: removeItem(need(c), a.itemId), result: 'Removed' } }),
  lockActivity: define('edit', 'Locks an activity so nothing moves it. Only the traveller can unlock.', z.object({ itemId, locked: z.boolean().default(true) }), (c, a) => { if (c.actor === 'agent' && !a.locked) throw new LockedError('Only the traveller can unlock an activity'); return { trip: patchItem(need(c), a.itemId, { locked: a.locked }), result: 'Done' } }),
  planDays: define('edit', 'Fills free time in a stop with nearby, open places. Keeps existing activities.', z.object({ stopId, perDay: z.number().int().min(1).max(5).default(3) }), (c, a) => { const t = need(c); stopOf(t, a.stopId); const next = planStop(t, a.stopId, a.perDay); return { trip: next, result: { added: next.items.length - t.items.length } } }),
  optimizeDay: define('edit', 'Reorders one day to reduce travel, respecting opening hours and locks.', z.object({ stopId, day }), (c, a) => { const t = need(c), r = optimizeDay(t, a.stopId, a.day); if (!r) throw new PlanError(dayItems(t, a.stopId, a.day).length > 9 ? 'Days with more than 9 activities cannot be ordered exactly' : 'No order of this day respects opening hours and locks'); return { trip: r.trip, result: { minutesSaved: r.saved } } }),
  swapDays: define('edit', 'Exchanges the plans of two days in one stop, for example to keep outdoor plans away from rain.', z.object({ stopId, a: day, b: day }), (c, a) => ({ trip: swapDays(need(c), a.stopId, a.a, a.b), result: 'Swapped' })),
  updateTripConstraints: define('edit', 'Changes budget, dates, travellers, interests or cabin.', constraints, (c, a) => {
    const t = need(c)
    let next: Trip = { ...t, budget: a.budget !== undefined ? major(a.budget, t.budget.currency) : t.budget, budgetStrict: a.strict ?? t.budgetStrict, days: a.days ?? t.days, start: a.start ?? t.start, interests: a.interests ?? t.interests, stepFree: a.stepFree ?? t.stepFree, cabin: a.cabin ?? t.cabin, returnHome: a.returnHome ?? t.returnHome, foodLevel: a.foodLevel ?? t.foodLevel, contingencyPct: a.contingencyPct ?? t.contingencyPct, originId: a.originId ?? t.originId, updatedAt: new Date().toISOString() }
    if (a.originId && !findCity(a.originId)) throw new PlanError('Unknown city')
    if (a.travelers && a.travelers !== t.travelers.length) next.travelers = Array.from({ length: a.travelers }, (_, i) => t.travelers[i] ?? { id: uid('p'), name: `Traveller ${i + 1}`, type: 'adult' })
    if (a.airport) { const c = findCity(a.airport.cityId); if (!c || !airportsNear(c).some((x) => x.code === a.airport!.code)) throw new PlanError('That airport does not serve this city'); next.airports = { ...t.airports, [c.id]: a.airport.code } }
    const reprices = !!a.airport || next.days !== t.days || next.start !== t.start || next.cabin !== t.cabin || next.returnHome !== t.returnHome || next.originId !== t.originId || next.travelers.length !== t.travelers.length
    if (a.stays) next = { ...next, stops: next.stops.map((s) => (s.locked || (s.stay && !invented(s.stay)) ? s : { ...s, stay: pickStay(next, s.cityId, ({ simple: 1, comfortable: 2, upscale: 3 } as const)[a.stays!]) })) }
    if (a.prefer) next = releg({ ...next, prefer: a.prefer === 'any' ? undefined : a.prefer })
    if (reprices && t.stops.length) next = settle(t.flightLocked || !t.flight ? fitNights(next) : requote(next))
    return { trip: next, result: 'Updated' }
  }),
  requoteFlights: define('edit', 'Prices the flights again for the current route and dates.', z.object({}), (c) => ({ trip: requote(need(c)), result: 'Priced' })),
  fitNights: define('edit', 'Adjusts nights so they match the flight dates.', z.object({ keep: z.string().max(100).optional() }), (c, a) => ({ trip: fitNights(need(c), a.keep), result: 'Adjusted' })),
  reportDelay: define('edit', 'Something on the way runs late or was missed. Moves what follows and keeps bookings where they are.', z.object({ target: z.string().max(100).describe('"flight-0" for the way out, "flight-1" for the way back, "leg-" plus the stop id for a connection'), minutes: z.number().int().min(5).max(4320) }), (c, a) => ({ trip: settle(delay(need(c), a.target, a.minutes)), result: 'Moved what follows' })),
  replaceActivity: define('edit', 'An activity cannot happen. Removes it and fills that time with something open nearby.', z.object({ itemId }), (c, a) => { const t = need(c), i = itemOf(c, a.itemId), rest = removeItem({ ...t, items: t.items.map((x) => (x.id === i.id ? { ...x, locked: false } : x)) }, i.id), next = planStop(rest, i.stopId, Math.min(5, dayItems(t, i.stopId, i.day).filter((x) => x.category !== 'restaurant').length || 1), i.day); return { trip: next, result: next.items.length > rest.items.length ? 'Replaced' : 'Removed: nothing else fits' } }),
  createTripAlternative: define('edit', 'Proposes one of the plans returned by optimizeItinerary as a separate scenario.', z.object({ strategy: z.enum(['balanced', 'cheapest', 'fastest', 'comfort', 'immersive']) }), (c, a) => { const t = need(c), alt = (c.alternatives ?? optimizeTrip(t, c.rates).alternatives).find((x) => x.strategy === a.strategy); if (!alt) throw new PlanError('That strategy gives the same plan as another one'); return { trip: alt.trip, result: explain(t, metrics(t, c.rates), alt.trip, alt.metrics).map((m) => text(m, t.budget.currency)) } }),

  // --- interface
  focusMap: define('ui', 'Moves the camera to a city or place.', z.object({ cityId: cityId.optional(), placeId: z.string().max(80).optional() }), (_, a) => { const p = a.placeId ? (placeById.get(a.placeId) ?? restaurantById.get(a.placeId)) : a.cityId ? findCity(a.cityId) : undefined; if (!p) throw new PlanError('Unknown place'); return { result: 'Camera requested', ui: { type: 'focusMap', lat: p.lat, lon: p.lon, zoom: a.placeId ? 15 : 11, label: p.name } } }),
  highlightRoute: define('ui', 'Highlights the flight or a leg on the globe.', z.object({ target: z.string().regex(/^(flight|leg-\d{1,2})$/) }), (_, a) => ({ result: 'Highlighted', ui: { type: 'highlightRoute', target: a.target } })),
  selectMapLayer: define('ui', 'Shows or hides a map layer.', z.object({ layer: z.enum(LAYERS), visible: z.boolean() }), (_, a) => ({ result: 'Done', ui: { type: 'selectMapLayer', ...a } })),
  openView: define('ui', 'Opens a part of the application.', z.object({ mode: z.enum(MODES), panel: z.enum(['overview', 'flights', 'stay', 'day', 'prepare', 'road']).optional(), stopId: stopId.optional() }), (_, a) => ({ result: 'Opened', ui: { type: 'openView', ...a } })),
} satisfies Record<string, Command>
export type CommandName = keyof typeof COMMANDS

/** The only way anything changes a trip or moves the interface: unknown names and malformed arguments are rejected here. */
export function execute(name: string, args: unknown, ctx: Ctx): Outcome {
  if (!Object.hasOwn(COMMANDS, name)) throw new PlanError(`Unknown command ${name}`)
  const c: Command = COMMANDS[name as CommandName]
  const parsed = c.args.safeParse(args ?? {})
  if (!parsed.success) throw new PlanError(`Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'value'} ${i.message}`).join('; ')}`)
  return c.run(ctx, parsed.data)
}

/** Applies every suggested fix it can, dates and flights first. What does not fit anywhere stays as it was. */
export function fixAll(ctx: Ctx & { trip: Trip }, keep?: string): Trip {
  let trip = ctx.trip
  const tried = new Set<string>()
  for (;;) {
    const list = conflicts(trip).filter((c) => c.severity !== 'info' && c.fix && c.fix.command !== 'openView' && !tried.has(c.id + JSON.stringify(c.fix.args)))
    const next = list.find((c) => !c.itemId) ?? list[0]
    if (!next || tried.size > 200) return trip
    tried.add(next.id + JSON.stringify(next.fix!.args))
    try { trip = execute(next.fix!.command as CommandName, next.fix!.command === 'fitNights' ? { keep } : next.fix!.args, { ...ctx, trip }).trip ?? trip } catch { /* no room: left for the traveller */ }
  }
}

// ---------------------------------------------------------------- typed follow-ups without an AI model
export type Edits = { edits: { command: CommandName; args: Record<string, unknown> }[]; unread: string[] }
/** Understands short edits of the open trip ("add Naples", "Rome, not Paris", "3 people", "budget $4000", "18 days"). `unread` is what it could not use. null when nothing changes. */
export function interpretEdit(textIn: string, ctx: Ctx, currency = 'USD'): Edits | null {
  const t = ctx.trip
  if (!t) return null
  const s = ` ${plain(textIn.normalize('NFC'))} `, p = parseRequest(textIn, ctx.now, t.originId, currency), out: Edits['edits'] = [], unread = [...p.unread], said = (m: string) => !p.assumptions.some(([a]) => a.startsWith(m))
  const named = p.cityIds, stopIn = (id: string) => t.stops.find((x) => x.cityId === id), span = '(\\d{1,2})\\s*(?:nights?|noches?|days?|dias?)'
  const away = p.excluded.flatMap((id) => stopIn(id) ?? []), more = named.filter((id) => !stopIn(id))
  // "4 nights in Rome", "Rome for 4 nights", or one city and one number of nights anywhere in the sentence
  const stay = new Map(findCities(s, textIn).flatMap((m): [string, number][] => { const n = s.slice(0, m.at).match(new RegExp(`\\b${span}\\s+(?:in|en|at)\\s+$`)) ?? s.slice(m.end).match(new RegExp(`^\\s+(?:for\\s+|por\\s+|durante\\s+)?${span}\\b`)); return n ? [[m.id, +n[1]]] : [] }))
  const loose = s.match(/\b(\d{1,2})\s*(?:nights?|noches?)\b/)
  if (loose && !stay.size && named.length === 1) stay.set(named[0], +loose[1])
  const adding = /\b(add|include|also|agrega|agregar|anade|incluye|suma)\b/.test(s) || away.length > 0
  for (const st of away) out.push({ command: 'removeDestination', args: { stopId: st.id } })
  if (adding) for (const id of more) out.push({ command: 'addDestination', args: { cityId: id, ...(stay.has(id) ? { nights: stay.get(id) } : {}) } })
  for (const [id, nights] of stay) { const st = stopIn(id); if (st && named.includes(id)) out.push({ command: 'setNights', args: { stopId: st.id, nights } }) }
  if (named.length && !out.length) return null
  if (loose && named.length && !stay.size) unread.push(loose[0].trim())
  const change: Record<string, unknown> = {}
  if (p.budget) { const m = convert(p.budget, t.budget.currency, ctx.rates); change.budget = m.amount / 10 ** digits(m.currency) }
  if (said('{n} days long') && !stay.size && !(loose && named.length)) change.days = p.days
  if (said('{n} traveller')) change.travelers = p.travelers
  if (said('Dates are open')) change.start = p.start
  if (p.prefer) change.prefer = p.prefer
  if (p.cabin) change.cabin = p.cabin
  if (p.interests.length && !named.length) change.interests = [...new Set([...t.interests, ...p.interests])]
  if (Object.keys(change).length) out.push({ command: 'updateTripConstraints', args: change })
  if (/optimi|cheaper|faster|mas barato/.test(s)) out.push({ command: 'optimizeItinerary', args: {} })
  return out.length ? { edits: out, unread } : null
}

// ---------------------------------------------------------------- what if
export type WhatIf = { label: Msg; command: CommandName; args: Record<string, unknown> }
/** Questions worth asking about this trip. Each one is a command, so asking never changes the saved trip. */
export function whatIfs(t: Trip): WhatIf[] {
  const set = (label: Msg, args: z.input<typeof constraints>): WhatIf => ({ label, command: 'updateTripConstraints', args }), n = t.travelers.length, min = t.stops.length + 1
  const estimated = t.stops.filter((s) => invented(s.stay)), level = estimated.reduce((s, x) => s + x.stay!.comfort, 0) / Math.max(1, estimated.length)
  return [
    ...(n < 12 ? [set(['One more traveller'], { travelers: n + 1 })] : []), ...(n > 1 ? [set(['One traveller less'], { travelers: n - 1 })] : []),
    ...(t.days < 118 ? [set(['Two more days'], { days: t.days + 2 })] : []), ...(t.days - 2 >= min ? [set(['Two days less'], { days: t.days - 2 })] : []),
    set(['A week later'], { start: addDays(t.start, 7) }),
    ...(t.budget.amount ? [set(['Budget 10% higher'], { budget: Math.round((t.budget.amount * 1.1) / 10 ** digits(t.budget.currency)) })] : []),
    ...(!t.road && releg({ ...t, prefer: 'train' }).legs.some((l, i) => l.mode !== t.legs[i].mode) ? [set(['By train'], { prefer: 'train' })] : []),
    ...(estimated.length && level > 2 ? [set(['Simple stays'], { stays: 'simple' })] : []), ...(estimated.length && level < 4 ? [set(['Upscale stays'], { stays: 'upscale' })] : []),
    ...(t.stops.length > 1 ? t.stops.filter((s) => !s.locked).map((s): WhatIf => ({ label: ['Without {city}', { city: city(s.cityId).name }], command: 'removeDestination', args: { stopId: s.id } })) : []),
  ]
}
