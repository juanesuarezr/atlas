import { visitAllowance } from './budget.ts'
import { distanceKm } from './geo.ts'
import { usd } from './money.ts'
import { demoFlights, demoSlice, demoSource, demoStays, expired, flightDates, guessedTimes, invented, outdated } from './providers.ts'
import { addDays, clock, diffDays, isOpen, offsetMinutes, openOn, span, weekday, zonedToUtc } from './time.ts'
import type { City, FlightOffer, Item, Leg, Mode, Money, Msg, Choice, Place, Restaurant, Source, StayOffer, Stop, Terms, Trip } from './types.ts'
import { airports, airportTz, city, gateway, groundLeg, placeById, restaurantById } from './world.ts'

export class LockedError extends Error {}
export class PlanError extends Error {}
export const uid = (p: string) => `${p}-${crypto.randomUUID().slice(0, 8)}`
const estimate = (provider: string, attribution?: string): Source => ({ provider, retrievedAt: new Date().toISOString(), dataType: 'estimated', attribution })
type Point = { lat: number; lon: number }

// ---------------------------------------------------------------- local travel
export type Hop = { day: number; fromId: string; toId: string; from: Point; to: Point; km: number; minutes: number; cents: number; mode: 'walk' | 'transit' }

/** Distance-based approximation, always labelled as such. The factor 1.3 turns a straight line into a plausible street distance. */
export function approxHop(from: Point, to: Point, c: City): Omit<Hop, 'day' | 'fromId' | 'toId'> {
  const km = distanceKm(from, to) * 1.3
  return km <= 1.9
    ? { from, to, km, minutes: Math.ceil((km / 4.7) * 60), cents: 0, mode: 'walk' }
    : { from, to, km, minutes: Math.ceil(9 + (km / 17) * 60), cents: Math.round((c.transit * 100) / 3), mode: 'transit' }
}
/** Nothing automatic may move or drop it: the traveller locked it or has a booking. */
export const held = (i: Pick<Item, 'locked' | 'status'>) => i.locked || i.status === 'confirmed'
/** A flight someone chose or paid. Estimates may be swapped freely, this may not. */
export const flightHeld = (t: Trip) => !!t.flight && (t.flightLocked || !invented(t.flight) || t.paid.includes('flight'))
const located = (i: Item): i is Item & Point => i.lat !== undefined && i.lon !== undefined
export const dayItems = (trip: Trip, stopId: string, day: number) => trip.items.filter((i) => i.stopId === stopId && i.day === day).sort((a, b) => a.start - b.start)

export function hops(trip: Trip, stopId: string, stay: StayOffer | null | undefined = trip.stops.find((s) => s.id === stopId)?.stay): Hop[] {
  const stop = trip.stops.find((s) => s.id === stopId)
  if (!stop) return []
  const c = city(stop.cityId), out: Hop[] = []
  for (const day of new Set(trip.items.filter((i) => i.stopId === stopId).map((i) => i.day))) {
    const pts: ({ id: string } & Point)[] = dayItems(trip, stopId, day).filter(located)
    if (!pts.length) continue
    const chain = stay ? [stay, ...pts, stay] : pts
    for (let i = 1; i < chain.length; i++) out.push({ day, fromId: chain[i - 1].id, toId: chain[i].id, ...approxHop(chain[i - 1], chain[i], c) })
  }
  return out
}

// ---------------------------------------------------------------- intercity legs
const cents = (n: number) => ({ amount: Math.round(n), currency: 'USD' })
export function legOptions(aId: string, bId: string, date: string): Leg[] {
  const a = city(aId), b = city(bId), km = distanceKm(a, b), out: Leg[] = []
  const base = { transfers: 0, departMin: 600, locked: false }
  const rail = groundLeg('rail', aId, bId)
  if (rail) out.push({ ...base, mode: 'train', minutes: rail.minutes, km: rail.km ?? Math.round(km * 1.2), price: usd(rail.usd!), perPerson: true, source: estimate('ATLAS estimate', 'Typical fast journey and fare. Not a timetable.') })
  if (a.land === b.land) {
    const road = groundLeg('road', aId, bId)
    const roadKm = road?.km ?? Math.round(km * 1.35), minutes = road?.minutes ?? Math.round((roadKm / 72) * 60 + 20)
    const src = road ? { ...estimate('Valhalla / OpenStreetMap', '© OpenStreetMap contributors, ODbL'), dataType: 'cached' as const } : estimate('ATLAS estimate', 'Straight-line distance x 1.35 at 72 km/h. Not a measured route.')
    if (km < 1200) out.push({ ...base, mode: 'drive', minutes, km: roadKm, price: cents(roadKm * 13 + 6000), perPerson: false, source: src })
    if (km < 900) out.push({ ...base, mode: 'bus', minutes: Math.round(minutes * 1.25 + 25), km: roadKm, price: cents(roadKm * 7 + 600), perPerson: true, source: estimate('ATLAS estimate', 'Assumes a coach service exists. Check operators.') })
  }
  const ferry = groundLeg('ferry', aId, bId)
  if (ferry) out.push({ ...base, mode: 'ferry', minutes: ferry.minutes, km: Math.round(km), price: usd(ferry.usd!), perPerson: true, source: estimate('ATLAS estimate', 'Typical crossing and fare. Some ferries run only part of the year.') })
  const ga = gateway(a), gb = gateway(b)
  if (km > 280 && ga.code !== gb.code) {
    const best = demoSlice(ga.code, gb.code, date).sort((x, y) => x.cents + x.slice.minutes * 25 - y.cents - y.slice.minutes * 25)[0]
    // 3h30 covers both transfers, check-in, security and bags: boarding is never instantaneous
    if (best) out.push({ ...base, mode: 'flight', minutes: best.slice.minutes + 210, km: Math.round(km), price: cents(best.cents), perPerson: true, transfers: best.stops, source: demoSource(), note: `${ga.code} to ${gb.code}, door to door including airport time` })
  }
  return out
}
/** Price per person plus $16 for each hour door to door. */
export const legWeight = (l: Leg, party = 2) => l.price.amount / 100 / (l.perPerson ? 1 : party) + (l.minutes / 60) * 16
export type Advice = { leg: Leg; badges: ('Recommended' | 'Cheapest' | 'Fastest')[]; why: Msg }
/** Every way to get from one city to the next, best first, each with the reason in one sentence. */
export function adviseLegs(options: Leg[], party = 2): Advice[] {
  if (!options.length) return []
  const each = (l: Leg) => l.price.amount / (l.perPerson ? 1 : party), list = options.toSorted((a, b) => legWeight(a, party) - legWeight(b, party))
  const quick = options.reduce((a, b) => (b.minutes < a.minutes ? b : a)), cheap = options.reduce((a, b) => (each(b) < each(a) ? b : a)), air = options.find((l) => l.mode === 'flight'), land = options.filter((l) => l.mode !== 'flight').sort((a, b) => a.minutes - b.minutes)[0]
  const why = (l: Leg): Msg => {
    if (l === quick && l === cheap) return options.length > 1 ? ['The cheapest and the fastest'] : ['The only practical way we know']
    if (l.mode === 'flight') return !land ? ['No land route: flying is the practical way'] : land.minutes > l.minutes ? ['{x} faster than going by land, airport time included', { x: span(land.minutes - l.minutes) }] : ['Slower than going by land once airport time is counted']
    if (l.mode === 'drive') return ['Stop wherever you like. One-way rental fees are not included.']
    if (air && l.minutes <= air.minutes) return ['{x} faster than flying, from centre to centre', { x: span(air.minutes - l.minutes) }]
    if (air && l.minutes - air.minutes <= 90) return ['Only {x} longer than flying, without airports or luggage limits', { x: span(l.minutes - air.minutes) }]
    if (l === cheap) return ['The cheapest, {x} longer than the fastest', { x: span(l.minutes - quick.minutes) }]
    return ['{x} longer than the fastest', { x: span(l.minutes - quick.minutes) }]
  }
  return list.map((leg, i) => ({ leg, badges: [...(i ? [] : ['Recommended' as const]), ...(leg === cheap ? ['Cheapest' as const] : []), ...(leg === quick ? ['Fastest' as const] : [])], why: why(leg) }))
}
export function defaultLeg(a: string, b: string, date: string, only?: Mode): Leg {
  const opts = legOptions(a, b, date), pool = only && opts.some((o) => o.mode === only) ? opts.filter((o) => o.mode === only) : opts
  if (!pool.length) throw new PlanError(`No plausible connection between ${city(a).name} and ${city(b).name}`)
  return pool.reduce((x, y) => (legWeight(y) < legWeight(x) ? y : x))
}

// ---------------------------------------------------------------- schedule
export type StopDates = { stop: Stop; city: City; nights: number; arrive: string; depart: string; from: number; until: number }
const returnSlice = (t: Trip) => (t.flight && t.returnHome && t.flight.slices.length > 1 ? flightDates(t.flight).at(-1)! : null)

/** Dates for every stop, derived from the flight, the nights and the legs. `from`/`until` bound usable minutes on the first and last day. */
export function stopSchedule(trip: Trip): StopDates[] {
  const out: StopDates[] = []
  const inbound = trip.flight ? flightDates(trip.flight)[0].arrive : null
  let date = inbound?.date ?? trip.start, from = inbound ? inbound.minutes + 90 : 540
  if (from >= 1440) { date = addDays(date, 1); from -= 1440 }
  trip.stops.forEach((stop, i) => {
    const depart = addDays(date, stop.nights), leg = trip.legs[i], back = returnSlice(trip)
    const until = leg ? leg.departMin - 30 : back ? (back.depart.date === depart ? back.depart.minutes - 210 : 720) : 1440
    out.push({ stop, city: city(stop.cityId), nights: stop.nights, arrive: date, depart, from, until })
    if (leg) {
      const next = city(trip.stops[i + 1].cityId).tz, tz = city(stop.cityId).tz, at = Date.parse(depart) + leg.departMin * 6e4
      // Clocks change on the way: 10 hours from Dubai to Singapore land 14 hours later on the wall
      const end = leg.departMin + leg.minutes + 30 + (next === tz ? 0 : offsetMinutes(at, next) - offsetMinutes(at, tz))
      date = addDays(depart, Math.floor(end / 1440)); from = ((end % 1440) + 1440) % 1440
    }
  })
  return out
}
export const flightTerms = (t: Trip): Terms => ({ from: t.start, nights: t.returnHome ? t.days : 0, party: t.travelers.length })
/** The chosen flight was priced for another version of this trip. */
export const flightOutdated = (t: Trip) => !!t.flight && !invented(t.flight) && (outdated(t.flight, flightTerms(t)) || t.flight.cabin !== t.cabin)
export const stayTerms = (t: Trip, s: Pick<StopDates, 'arrive' | 'nights'>): Terms => ({ from: s.arrive, nights: s.nights, party: t.travelers.length })
export function endDate(trip: Trip): string {
  const last = stopSchedule(trip).at(-1)?.depart ?? addDays(trip.start, trip.days - 1), back = returnSlice(trip)
  return back && back.arrive.date > last ? back.arrive.date : last
}
export const dayCount = (trip: Trip) => diffDays(trip.start, endDate(trip)) + 1

export type Entry = { id: string; kind: 'flight' | 'leg' | 'checkin' | 'checkout' | 'item'; start: number; end: number; label: Msg; stopId?: string; item?: Item; leg?: number }
export type Day = { n: number; date: string; stopId?: string; stopDay?: number; entries: Entry[] }

export function days(trip: Trip): Day[] {
  const sched = stopSchedule(trip)
  const list: Day[] = Array.from({ length: dayCount(trip) }, (_, i) => ({ n: i + 1, date: addDays(trip.start, i), entries: [] }))
  const on = (date: string) => list.find((d) => d.date === date)
  for (const s of sched) for (const d of list) if (d.date >= s.arrive && d.date <= s.depart) { d.stopId = s.stop.id; d.stopDay = diffDays(s.arrive, d.date) }
  if (trip.flight) flightDates(trip.flight).forEach((f, i) => {
    const same = f.depart.date === f.arrive.date
    on(f.depart.date)?.entries.push({ id: `flight-${i}`, kind: 'flight', start: f.depart.minutes, end: same ? f.arrive.minutes : 1440, label: [guessedTimes(trip.flight) ? 'Flight {a} to {b}, estimated time' : 'Flight {a} to {b}', { a: f.from, b: f.to }] })
    if (!same) on(f.arrive.date)?.entries.push({ id: `land-${i}`, kind: 'flight', start: f.arrive.minutes, end: f.arrive.minutes, label: ['Land at {b}', { b: f.to }] })
  })
  sched.forEach((s, i) => {
    if (s.stop.stay) {
      const at = Math.max(s.from, 900)
      on(s.arrive)?.entries.push({ id: `in-${s.stop.id}`, kind: 'checkin', start: Math.min(at, 1439), end: Math.min(at, 1439), label: invented(s.stop.stay) ? ['Check in where you choose to stay'] : ['Check in at {name}', { name: s.stop.stay.name }], stopId: s.stop.id })
      const out = Math.min(Math.max(s.until - 30, 0), 660)
      on(s.depart)?.entries.push({ id: `out-${s.stop.id}`, kind: 'checkout', start: out, end: out, label: invented(s.stop.stay) ? ['Check out'] : ['Check out of {name}', { name: s.stop.stay.name }], stopId: s.stop.id })
    }
    const leg = trip.legs[i]
    if (leg) on(s.depart)?.entries.push({ id: `leg-${s.stop.id}`, kind: 'leg', leg: i, start: leg.departMin, end: Math.min(1440, leg.departMin + leg.minutes), label: ['Travel to {city}', { city: sched[i + 1].city.name }], stopId: s.stop.id })
    for (const item of trip.items) if (item.stopId === s.stop.id) on(addDays(s.arrive, item.day))?.entries.push({ id: item.id, kind: 'item', start: item.start, end: item.start + item.minutes, label: [item.title], stopId: s.stop.id, item })
  })
  for (const d of list) d.entries.sort((a, b) => a.start - b.start || a.end - b.end)
  return list
}
/** UTC instants of an item, using the city's own time zone. */
export function instants(s: StopDates, item: Item): [Date, Date] {
  const a = zonedToUtc(addDays(s.arrive, item.day), item.start, s.city.tz)
  return [a, new Date(a.getTime() + item.minutes * 6e4)]
}

// ---------------------------------------------------------------- conflicts
export type Fix = { label: Msg; command: string; args: Record<string, unknown> }
export type Conflict = { id: string; severity: 'error' | 'warn' | 'info'; msg: Msg; stopId?: string; day?: number; itemId?: string; fix?: Fix }

const hoursOf = (i: Item) => (i.placeId ? (placeById.get(i.placeId)?.hours ?? restaurantById.get(i.placeId)?.hours) : undefined)
const up5 = (m: number) => Math.ceil(m / 5) * 5

export function conflicts(trip: Trip): Conflict[] {
  const out: Conflict[] = []
  const sched = stopSchedule(trip)
  const move = (i: Item, day: number, start: number): Fix | undefined => (held(i) || start < 0 || start + i.minutes > 1440 ? undefined : { label: ['Move to {time}', { time: clock(start) }], command: 'moveActivity', args: { itemId: i.id, day, start } })
  for (const s of sched) {
    const { stop } = s
    for (let day = 0; day <= Math.max(stop.nights, ...trip.items.filter((i) => i.stopId === stop.id).map((i) => i.day)); day++) {
      const list = dayItems(trip, stop.id, day), date = addDays(s.arrive, day)
      list.forEach((i, k) => {
        const at = { stopId: stop.id, day, itemId: i.id }
        if (day > stop.nights) { out.push({ ...at, id: `late-${i.id}`, severity: 'error', msg: ['{item} falls after you leave {city}', { item: i.title, city: s.city.name }], fix: held(i) ? undefined : { label: ['Find a free slot'], command: 'rescheduleActivity', args: { itemId: i.id } } }); return }
        if (day === 0 && i.start < s.from) out.push({ ...at, id: `early-${i.id}`, severity: 'error', msg: ['{item} starts before you can be in {city} ({time})', { item: i.title, city: s.city.name, time: clock(s.from) }], fix: move(i, day, up5(s.from)) })
        if (day === stop.nights && i.start + i.minutes > s.until) out.push({ ...at, id: `leave-${i.id}`, severity: 'error', msg: ['{item} runs past your departure from {city} ({time})', { item: i.title, city: s.city.name, time: clock(Math.max(0, s.until)) }], fix: held(i) ? undefined : { label: ['Find a free slot'], command: 'rescheduleActivity', args: { itemId: i.id } } })
        const slots = openOn(hoursOf(i), weekday(date))
        if (isOpen(slots, i.start, i.minutes) === false) {
          const next = slots!.find(([a, b]) => b - a >= i.minutes && a >= i.start) ?? slots!.find(([a, b]) => b - a >= i.minutes)
          out.push({ ...at, id: `shut-${i.id}`, severity: 'error', msg: slots!.length ? ['{item} is open {hours} that day', { item: i.title, hours: slots!.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(', ') }] : ['{item} is closed that day', { item: i.title }], fix: next ? move(i, day, next[0] >= i.start ? next[0] : Math.max(next[0], next[1] - i.minutes)) : held(i) ? undefined : { label: ['Find a free slot'], command: 'rescheduleActivity', args: { itemId: i.id } } })
        }
        const prev = list[k - 1]
        if (prev) {
          const gap = i.start - prev.start - prev.minutes, need = located(prev) && located(i) ? approxHop(prev, i, s.city).minutes : 0
          const fix = move(i, day, up5(prev.start + prev.minutes + need)) ?? move(prev, day, Math.floor((i.start - need - prev.minutes) / 5) * 5)
          if (gap < 0) out.push({ ...at, id: `clash-${i.id}`, severity: 'error', msg: ['{b} overlaps {a}', { a: prev.title, b: i.title }], fix })
          else if (gap < need) out.push({ ...at, id: `gap-${i.id}`, severity: 'warn', msg: ['{b} needs about {need} of travel from {a}, only {gap} available', { a: prev.title, b: i.title, need: span(need), gap: span(gap) }], fix })
        }
        if (trip.stepFree && i.placeId && placeById.get(i.placeId)?.wheelchair === 'no') out.push({ ...at, id: `step-${i.id}`, severity: 'warn', msg: ['OpenStreetMap marks {item} as not wheelchair accessible', { item: i.title }] })
      })
    }
    if (stop.stay && !invented(stop.stay) && (outdated(stop.stay, stayTerms(trip, s)) || expired(stop.stay))) out.push({ id: `price-${stop.id}`, severity: 'warn', stopId: stop.id, msg: [outdated(stop.stay, stayTerms(trip, s)) ? 'The price of {name} was for other dates, nights or travellers' : 'The price of {name} is old and may have changed', { name: stop.stay.name }], fix: { label: ['Check the price'], command: 'openView', args: { mode: 'plan', panel: 'stay', stopId: stop.id } } })
    if (!stop.stay) out.push({ id: `nostay-${stop.id}`, severity: 'warn', stopId: stop.id, msg: ['No accommodation chosen in {city}', { city: s.city.name }] })
    else if (trip.stepFree && !stop.stay.stepFree) out.push({ id: `stepstay-${stop.id}`, severity: 'warn', stopId: stop.id, msg: invented(stop.stay) ? ['Look for a step-free place to stay in {city}', { city: s.city.name }] : ['{name} is not listed as step-free', { name: stop.stay.name }] })
  }
  const last = sched.at(-1), back = returnSlice(trip)
  if (last && back) {
    if (back.depart.date !== last.depart) out.push({ id: 'return-date', severity: 'error', msg: ['Your return flight leaves on {a} but your last night ends on {b}', { a: back.depart.date, b: last.depart }], fix: { label: ['Adjust nights to the flight'], command: 'fitNights', args: {} } })
    const g = airports[back.from], reach = g ? distanceKm(g, last.city) : 0
    if (reach > 200) out.push({ id: 'return-place', severity: 'error', msg: ['Your return flight leaves from {a}, {km} km from {city}', { a: back.from, km: Math.round(reach), city: last.city.name }], fix: trip.flightLocked ? undefined : { label: ['Price flights again'], command: 'requoteFlights', args: {} } })
  }
  if (trip.flight && sched[0]) {
    const f = flightDates(trip.flight)[0], a = airports[f.to]
    if (f.depart.date !== trip.start) out.push({ id: 'start-date', severity: 'error', msg: ['Your outbound flight is on {a} but the trip starts on {b}', { a: f.depart.date, b: trip.start }], fix: trip.flightLocked ? undefined : { label: ['Price flights again'], command: 'requoteFlights', args: {} } })
    if (a && distanceKm(a, sched[0].city) > 200) out.push({ id: 'arrive-place', severity: 'error', msg: ['Your flight lands at {a}, far from {city}', { a: f.to, city: sched[0].city.name }], fix: trip.flightLocked ? undefined : { label: ['Price flights again'], command: 'requoteFlights', args: {} } })
    const again = { label: ['Check the price'] as Msg, command: 'openView', args: { mode: 'plan', panel: 'flights' } }
    if (flightOutdated(trip)) out.push({ id: 'price-flight', severity: 'warn', msg: ['The price of your flight was for other dates, travellers or cabin'], fix: again })
    else if (expired(trip.flight)) out.push({ id: 'expired', severity: 'warn', msg: ['This flight offer has expired. Search again for a current price.'], fix: again })
    trip.flight.slices.forEach((sl, i) => sl.segments.slice(1).forEach((g, k) => {
      const wait = (Date.parse(g.depart) - Date.parse(sl.segments[k].arrive)) / 6e4, min = trip.flight!.selfTransfer ? 180 : 75
      if (wait < min) out.push({ id: `conn-${i}-${k}`, severity: 'warn', msg: ['Only {wait} to connect in {a}', { wait: span(wait), a: g.from }] })
    }))
    if (trip.flight.selfTransfer) out.push({ id: 'self', severity: 'info', msg: ['Self-transfer: you collect bags and check in again, and a missed connection is your risk'] })
  }
  trip.legs.forEach((l, i) => {
    const names = { a: city(trip.stops[i].cityId).name, b: city(trip.stops[i + 1].cityId).name }
    if (!trip.road || l.mode !== 'drive') return
    if (l.minutes > trip.road.maxDailyMinutes) out.push({ id: `drive-${i}`, severity: 'warn', msg: ['{a} to {b} is {time} of driving, above your {max} daily limit', { ...names, time: span(l.minutes), max: span(trip.road.maxDailyMinutes) }] })
    if (trip.road.fuel === 'electric' && l.km > trip.road.rangeKm * 0.8) out.push({ id: `ev-${i}`, severity: 'info', msg: ['{a} to {b} needs about {n} charging stops. Charger availability is not checked.', { ...names, n: Math.ceil(l.km / (trip.road.rangeKm * 0.8)) - 1 }] })
  })
  return out
}

// ---------------------------------------------------------------- edits (pure: every function returns a new trip)
const stamp = (t: Trip): Trip => ({ ...t, updatedAt: new Date().toISOString() })
const need = <T>(x: T | undefined, what: string): T => { if (x === undefined) throw new PlanError(`${what} not found`); return x }

/** Replaces the stops, keeping legs whose two ends are still neighbours and pricing the rest. */
export function withStops(t: Trip, stops: Stop[]): Trip {
  const known = new Map(t.legs.map((l, i) => [`${t.stops[i].id}>${t.stops[i + 1].id}`, l]))
  let date = t.start
  const legs = stops.slice(1).map((s, i) => { date = addDays(date, stops[i].nights); return known.get(`${stops[i].id}>${s.id}`) ?? defaultLeg(stops[i].cityId, s.cityId, date, t.road ? 'drive' : t.prefer) })
  const ids = new Set(stops.map((s) => s.id))
  return stamp({ ...t, stops, legs, items: t.items.filter((i) => ids.has(i.stopId)) })
}
export function addStop(t: Trip, cityId: string, nights?: number, index = t.stops.length): Trip {
  const c = city(cityId), stop: Stop = { id: uid('stop'), cityId, nights: nights ?? c.nights, locked: false, stay: pickStay(t, cityId) }
  return withStops(t, t.stops.toSpliced(index, 0, stop))
}
export function removeStop(t: Trip, stopId: string): Trip {
  const s = need(t.stops.find((x) => x.id === stopId), 'Stop')
  const fixed = t.items.find((i) => i.stopId === stopId && held(i))
  if (s.locked || fixed) throw new LockedError(fixed ? `${fixed.title} is ${fixed.locked ? 'locked' : 'a confirmed booking'}` : `${city(s.cityId).name} is locked`)
  return withStops(t, t.stops.filter((x) => x.id !== stopId))
}
export function moveStop(t: Trip, stopId: string, to: number): Trip {
  const from = t.stops.findIndex((x) => x.id === stopId)
  const s = need(t.stops[from], 'Stop')
  const target = Math.max(0, Math.min(t.stops.length - 1, to)), next = t.stops.toSpliced(from, 1).toSpliced(target, 0, s)
  const shifted = t.stops.find((x, i) => x.locked && next[i].id !== x.id)
  if (shifted) throw new LockedError(`${city(shifted.cityId).name} is locked in place`)
  return withStops(t, next)
}
export function patchStop(t: Trip, stopId: string, patch: Partial<Pick<Stop, 'nights' | 'stay' | 'locked'>>): Trip {
  const s = need(t.stops.find((x) => x.id === stopId), 'Stop')
  if (s.locked && patch.locked === undefined) throw new LockedError(`${city(s.cityId).name} is locked`)
  return stamp({ ...t, stops: t.stops.map((x) => (x.id === stopId ? { ...x, ...patch } : x)) })
}
export function patchItem(t: Trip, itemId: string, patch: Partial<Omit<Item, 'id'>>): Trip {
  const i = need(t.items.find((x) => x.id === itemId), 'Activity')
  const harmless = Object.keys(patch).every((k) => ['locked', 'notes'].includes(k))
  if (i.locked && !harmless && patch.locked !== false) throw new LockedError(`${i.title} is locked`)
  return stamp({ ...t, items: t.items.map((x) => (x.id === itemId ? { ...x, ...patch } : x)) })
}
export function removeItem(t: Trip, itemId: string): Trip {
  const i = need(t.items.find((x) => x.id === itemId), 'Activity')
  if (i.locked) throw new LockedError(`${i.title} is locked`)
  return stamp({ ...t, items: t.items.filter((x) => x.id !== itemId), rejected: i.placeId ? [...new Set([...t.rejected, i.placeId])].slice(-200) : t.rejected })
}
export function setLeg(t: Trip, index: number, leg: Leg): Trip {
  if (need(t.legs[index], 'Leg').locked && leg.locked) throw new LockedError('This connection is locked')
  return stamp({ ...t, legs: t.legs.with(index, leg) })
}

const isRestaurant = (p: Place | Restaurant): p is Restaurant => 'cuisine' in p
export function itemFrom(p: Place | Restaurant, stopId: string, day: number, start: number): Item {
  const food = isRestaurant(p)
  const allowance = food ? 0 : visitAllowance(p.category, p.fee)
  return {
    id: uid('item'), stopId, day, start, minutes: food ? 75 : p.visitMinutes, title: p.name.slice(0, 160), category: food ? 'restaurant' : p.category, placeId: p.id, lat: p.lat, lon: p.lon,
    cost: food ? null : allowance ? usd(allowance) : null, costBasis: food ? 'food' : allowance ? 'allowance' : p.fee === 'no' ? 'free' : 'unknown', status: 'planned', locked: false, optional: false, priority: 2, notes: '',
  }
}
/** Something picked in the marketplace becomes an activity, tied to the bundled place when there is one. */
export function itemFromChoice(p: Choice, stopId: string): Item {
  const known = p.placeId ? (placeById.get(p.placeId) ?? restaurantById.get(p.placeId)) : undefined
  if (known) return { ...itemFrom(known, stopId, 0, 0), priority: 1 }
  return { id: uid('item'), stopId, day: 0, start: 0, minutes: p.minutes, title: p.title, category: p.category, url: p.url, lat: p.lat, lon: p.lon, cost: p.cost ?? null, costBasis: p.cost ? 'quote' : p.category === 'restaurant' ? 'food' : 'unknown', status: 'planned', locked: false, optional: false, priority: 1, notes: '' }
}
const OUTDOOR = new Set(['beach', 'garden', 'park', 'viewpoint', 'bridge', 'square', 'lake', 'waterfall', 'mountain', 'street', 'historic site', 'zoo', 'theme park', 'monument'])
export const isOutdoor = (i: { category: string }) => OUTDOOR.has(i.category)
/** Exchanges the plans of two days in the same stop, times included. */
export function swapDays(t: Trip, stopId: string, a: number, b: number): Trip {
  const fixed = t.items.find((i) => i.stopId === stopId && (i.day === a || i.day === b) && held(i))
  if (fixed) throw new LockedError(`${fixed.title} is ${fixed.locked ? 'locked' : 'a confirmed booking'}`)
  return stamp({ ...t, items: t.items.map((i) => (i.stopId !== stopId ? i : i.day === a ? { ...i, day: b } : i.day === b ? { ...i, day: a } : i)) })
}
/** Where to move the outdoor plans of a rainy day: the driest day with fewer of them, when the swap causes no new conflict. */
export function drierDay(t: Trip, stopId: string, day: number, rain: (number | null)[]): number | null {
  const outside = (d: number) => t.items.filter((i) => i.stopId === stopId && i.day === d && isOutdoor(i)).length, now = rain[day]
  if (now === null || now === undefined || now < 50 || !outside(day)) return null
  const errors = (x: Trip) => conflicts(x).filter((c) => c.severity === 'error').length, before = errors(t)
  const fits = (d: number) => { try { return errors(swapDays(t, stopId, day, d)) <= before } catch { return false } }
  return rain.map((r, d) => ({ r, d })).filter((x): x is { r: number; d: number } => x.r !== null && x.d !== day && x.r <= now - 30 && outside(x.d) < outside(day)).sort((x, y) => x.r - y.r).find((x) => fits(x.d))?.d ?? null
}
const EVENING = ['restaurant', 'street', 'square', 'viewpoint', 'bridge', 'theatre', 'opera house', 'landmark', 'monument', 'market']
/** Published hours, or a cautious 09:00 to 18:00 when they are unknown. For planning only: conflicts never claim a place is closed on a guess. */
export function visitWindows(i: { placeId?: string }, day: number): [number, number][] | null {
  const p = i.placeId ? placeById.get(i.placeId) : undefined, open = openOn(p?.hours ?? (i.placeId ? restaurantById.get(i.placeId)?.hours : undefined), day)
  return open ?? (p && !EVENING.includes(p.category) ? [[540, 1080]] : null)
}
/** First slot that respects arrival, departure, known opening hours, other activities and travel between them. */
export function freeSlot(t: Trip, stopId: string, i: Pick<Item, 'minutes' | 'lat' | 'lon' | 'placeId'> & { id?: string }, want?: { day?: number; start?: number }): { day: number; start: number } | null {
  const s = need(stopSchedule(t).find((x) => x.stop.id === stopId), 'Stop')
  const rest = t.items.filter((x) => x.id !== i.id)
  const count = (d: number) => rest.filter((x) => x.stopId === stopId && x.day === d).length
  const order = want?.day !== undefined ? [want.day] : Array.from({ length: s.nights + 1 }, (_, d) => d).sort((a, b) => count(a) - count(b) || a - b)
  for (const day of order) {
    const others = dayItems({ ...t, items: rest }, stopId, day), slots = visitWindows(i, weekday(addDays(s.arrive, day)))
    const lo = Math.max(day === 0 ? s.from : 0, want?.start ?? 540), hi = Math.min(day === s.nights ? s.until : 1440, 1320)
    for (let start = up5(lo); start + i.minutes <= hi; start += 15) {
      if (isOpen(slots, start, i.minutes) === false) continue
      const travel = (o: Item) => (located(o) && i.lat !== undefined && i.lon !== undefined ? approxHop(o, { lat: i.lat, lon: i.lon }, s.city).minutes : 0)
      if (others.every((o) => start >= o.start + o.minutes + travel(o) || start + i.minutes + travel(o) <= o.start)) return { day, start }
    }
  }
  return null
}

// ---------------------------------------------------------------- choices
export function pickStay(t: Pick<Trip, 'travelers'>, cityId: string, tier: 1 | 2 | 3 = 2): StayOffer {
  const all = demoStays(city(cityId)), band = all.filter((s) => (tier === 1 ? s.comfort <= 2 : tier === 2 ? s.comfort === 3 : s.comfort >= 4))
  const perNight = (s: StayOffer) => Math.ceil(t.travelers.length / s.capacity) * s.nightly.amount
  return band.reduce((a, b) => (perNight(b) < perNight(a) ? b : a))
}
/** The airport this trip uses for a city: the traveller's choice, or the usual one. */
export const airportOf = (t: Pick<Trip, 'airports'>, cityId: string) => t.airports?.[cityId] ?? gateway(city(cityId)).code
export function flightSearchFor(t: Trip) {
  if (!t.stops.length) return null
  const home = airportOf(t, t.originId), first = airportOf(t, t.stops[0].cityId), last = airportOf(t, t.stops.at(-1)!.cityId)
  const slices = [{ from: home, to: first, date: t.start }]
  if (t.returnHome) slices.push({ from: last, to: home, date: addDays(t.start, t.days - 1) })
  const children = t.travelers.filter((x) => x.type === 'child').length
  return slices.some((s) => s.from === s.to) ? null : { slices, adults: Math.max(1, t.travelers.length - children), children: t.travelers.length === children ? children - 1 : children, cabin: t.cabin }
}
export const quoteFlights = (t: Trip): FlightOffer[] => { const q = flightSearchFor(t); return q ? demoFlights(q) : [] }

/** Makes nights match the flight dates by changing the longest unlocked stay. Never drops a stop. */
/** `keep` is the stop whose nights the traveller just chose: it changes only when no other can. */
export function fitNights(t: Trip, keep?: string): Trip {
  const s = stopSchedule(t), back = returnSlice(t)
  if (!s.length) return t
  const target = back?.depart.date ?? addDays(t.start, t.days - 1)
  let gap = diffDays(s.at(-1)!.depart, target)
  const stops = t.stops.map((x) => ({ ...x }))
  while (gap !== 0) {
    const free = stops.filter((x) => !x.locked && (gap > 0 || x.nights > 1)), others = free.filter((x) => x.id !== keep), pool = others.length ? others : free
    if (!pool.length) throw new PlanError('There are fewer nights available than destinations. Remove a destination or add days.')
    const pick = pool.reduce((a, b) => (gap > 0 ? b.nights / city(b.cityId).nights < a.nights / city(a.cityId).nights : b.nights / city(b.cityId).nights > a.nights / city(a.cityId).nights) ? b : a)
    pick.nights += Math.sign(gap); gap -= Math.sign(gap)
  }
  return stamp({ ...t, stops })
}
export type OwnTimes = { depart: string; arrive: string; number?: string }
/** The flight the traveller bought or found. With its hours the calendar is real; without them it keeps the estimated ones, and says so. */
export function withOwnFlight(t: Trip, price: Money, times?: OwnTimes[]): Trip {
  const q = need(flightSearchFor(t) ?? undefined, 'Flight route'), base = t.flight ?? quoteFlights(t)[0], id = uid('own')
  const instant = (wall: string, code: string) => zonedToUtc(wall.slice(0, 10), +wall.slice(11, 13) * 60 + +wall.slice(14, 16), airportTz(code) ?? 'UTC')
  const slices = times?.map((x, i) => {
    const { from, to } = need(q.slices[i], 'Flight'), a = instant(x.depart, from), b = instant(x.arrive, to), minutes = Math.round((b.getTime() - a.getTime()) / 6e4)
    if (!(minutes > 0 && minutes <= 4320)) throw new PlanError('A flight must land after it leaves, and within three days')
    return { minutes, segments: [{ from, to, carrier: 'Your flight', number: x.number || undefined, depart: a.toISOString(), arrive: b.toISOString() }] }
  }) ?? need(base, 'Flight').slices
  const start = times ? times[0].depart.slice(0, 10) : t.start, days = times?.[1] ? diffDays(start, times[1].depart.slice(0, 10)) + 1 : t.days
  if (days < 1 || days > 180) throw new PlanError('The flight back leaves before you arrive')
  const next: Trip = { ...t, start, days, flightLocked: true }
  next.flight = { id, slices, price, cabin: t.cabin, bags: null, refundable: null, selfTransfer: false, source: { provider: 'You', retrievedAt: new Date().toISOString(), dataType: 'user' }, quoted: flightTerms(next) }
  return stamp(times ? fitNights(next) : next)
}
/** Something on the way runs late. Later dates follow, and nights shrink so the flight home still works. */
export function delay(t: Trip, target: string, minutes: number): Trip {
  const later = (iso: string) => new Date(Date.parse(iso) + minutes * 6e4).toISOString()
  let next = t
  if (target.startsWith('flight-') && t.flight?.slices[+target.slice(7)]) next = { ...t, flight: { ...t.flight, slices: t.flight.slices.map((s, i) => (i !== +target.slice(7) ? s : { ...s, segments: s.segments.map((g) => ({ ...g, depart: later(g.depart), arrive: later(g.arrive) })) })) } }
  else {
    const i = t.stops.findIndex((s) => target === `leg-${s.id}`)
    if (!t.legs[i]) throw new PlanError('That journey is not part of this trip')
    next = { ...t, legs: t.legs.with(i, { ...t.legs[i], minutes: t.legs[i].minutes + minutes }) }
  }
  try { return fitNights(next) } catch { return stamp(next) }
}
/** Chooses again every connection nobody fixed, after the traveller names a preferred way to move. */
export const releg = (t: Trip): Trip => { let date = t.start; return stamp({ ...t, legs: t.legs.map((l, i) => { date = addDays(date, t.stops[i].nights); return l.locked ? l : defaultLeg(t.stops[i].cityId, t.stops[i + 1].cityId, date, t.road ? 'drive' : t.prefer) }) }) }
export const tzOfStop = (t: Trip, stopId: string) => city(t.stops.find((s) => s.id === stopId)!.cityId).tz
