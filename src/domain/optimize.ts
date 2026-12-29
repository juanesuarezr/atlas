import { budget } from './budget.ts'
import { distanceKm } from './geo.ts'
import { digits } from './money.ts'
import { assemble, demoSlice, flightDates, partyCents, totalMinutes, connections, type SliceOption, invented } from './providers.ts'
import { addDays, weekday } from './time.ts'
import { airportOf, approxHop, conflicts, dayItems, fitNights, flightHeld, flightSearchFor, freeSlot, held, hops, itemFrom, legOptions, pickStay, quoteFlights, removeStop, stopSchedule, uid, visitWindows } from './trip.ts'
import type { City, Interest, Item, Leg, Msg, Place, Rates, Restaurant, StayOffer, Trip } from './types.ts'
import { airports, city, gateway, places, restaurants } from './world.ts'

export type Weights = { cost: number; time: number; comfort: number }
export type Strategy = 'cheapest' | 'fastest' | 'comfort' | 'immersive' | 'balanced' | 'custom'
export type Metrics = { total: number; minutes: number; connections: number; stayChanges: number; stops: number; freeHours: number; overnight: number; km: number; strain: number; conflicts: number; /** Cost of the part somebody quoted, and how many costs nobody knows. */ real: number; unknowns: number }
export type Alternative = { strategy: Strategy; trip: Trip; metrics: Metrics; why: Msg[] }
export type Relaxation = { msg: Msg; command: string; args: Record<string, unknown> }
export type OptimizeReport = {
  status: 'optimal' | 'infeasible'; ms: number; explored: number; frontier: { cost: number; minutes: number; strain: number }[]
  alternatives: Alternative[]; assumptions: Msg[]; relax: Relaxation[]; reason?: Msg
}

type Vec = { cost: number; minutes: number; strain: number }
const dominates = (a: Vec, b: Vec) => a.cost <= b.cost && a.minutes <= b.minutes && a.strain <= b.strain
/** Keeps non-dominated vectors only (first one wins ties). */
export function pareto<T extends Vec>(list: T[]): T[] {
  const kept: T[] = []
  for (const x of list.toSorted((a, b) => a.cost - b.cost || a.minutes - b.minutes || a.strain - b.strain)) if (!kept.some((k) => dominates(k, x))) kept.push(x)
  return kept
}

type Label = Vec & { order: number[]; legs: Leg[]; out?: SliceOption; back?: SliceOption }
const sliceStrain = (o: SliceOption) => o.stops * 2 + (o.overnight ? 3 : 0)
const legStrain = (l: Leg) => ({ train: 1, ferry: 1.5, bus: 1.5, drive: 1.5, flight: 2.5 })[l.mode] + l.transfers + l.minutes / 240

/** The ways the traveller accepts: by car on a road trip, the preferred one where it exists, otherwise all. */
export function waysFor(trip: Trip, a: string, b: string): Leg[] {
  const all = legOptions(a, b, trip.start), wanted = all.filter((l) => l.mode === (trip.road ? 'drive' : trip.prefer))
  return trip.road || wanted.length ? wanted : all
}

/**
 * Multi-objective Held-Karp: labels (cost, minutes, strain) per (visited set, last stop) with dominance pruning.
 * Exact for the additive model below. It is not a claim about every flight or hotel in the real world.
 */
export function routeFrontier(trip: Trip): { labels: Label[]; explored: number } {
  const n = trip.stops.length, party = trip.travelers.length
  const fixedFlight = flightHeld(trip), q = fixedFlight ? null : flightSearchFor(trip)
  const home = airportOf(trip, trip.originId), end = addDays(trip.start, trip.days - 1)
  const fixedEnds = !!trip.road || !q
  const slice = (o: SliceOption) => ({ cost: partyCents(o.cents, q!.adults, q!.children, trip.cabin, trip.returnHome ? 2 : 1), minutes: o.slice.minutes, strain: sliceStrain(o) })
  const opts = trip.stops.map((a, i) => trip.stops.map((b, j) => (i === j ? [] : waysFor(trip, a.cityId, b.cityId))))
  const lockedAfter = new Map(trip.legs.flatMap((l, i) => (l.locked || trip.paid.includes(`leg-${trip.stops[i].id}`) ? [[i, l] as const] : [])))
  const lockedInto = new Set([...lockedAfter.keys()].map((i) => i + 1))
  const allowed = (stop: number, pos: number) => (!trip.stops[stop].locked || stop === pos) && (!fixedEnds || ((pos !== 0 || stop === 0) && (pos !== n - 1 || stop === n - 1)))
  let explored = 0
  let layer = new Map<string, Label[]>()
  for (let i = 0; i < n; i++) {
    if (!allowed(i, 0) || lockedInto.has(i)) continue
    const base: Label = { cost: 0, minutes: 0, strain: 0, order: [i], legs: [] }
    const outs = q ? demoSlice(home, airportOf(trip, trip.stops[i].cityId), trip.start) : []
    layer.set(`${1 << i}:${i}`, pareto(outs.length ? outs.map((o) => ({ ...base, ...slice(o), out: o })) : [base]))
  }
  for (let pos = 1; pos < n; pos++) {
    const next = new Map<string, Label[]>()
    for (const [key, labels] of layer) {
      const [mask, last] = key.split(':').map(Number)
      const forced = lockedAfter.get(last)
      for (let j = 0; j < n; j++) {
        if (mask & (1 << j) || !allowed(j, pos) || (forced ? j !== last + 1 : lockedInto.has(j))) continue
        const k = `${mask | (1 << j)}:${j}`, bucket = next.get(k) ?? []
        for (const l of labels) for (const leg of forced ? [forced] : opts[last][j]) {
          explored++
          bucket.push({ ...l, cost: l.cost + leg.price.amount * (leg.perPerson ? party : 1), minutes: l.minutes + leg.minutes, strain: l.strain + legStrain(leg), order: [...l.order, j], legs: [...l.legs, leg] })
        }
        next.set(k, bucket)
      }
    }
    layer = new Map([...next].map(([k, v]) => [k, pareto(v)]))
  }
  const done: Label[] = []
  for (const [key, labels] of layer) {
    const last = +key.split(':')[1]
    const backs = q && trip.returnHome ? demoSlice(airportOf(trip, trip.stops[last].cityId), home, end) : []
    for (const l of labels) for (const b of backs.length ? backs : [undefined]) {
      const s = b ? slice(b) : { cost: 0, minutes: 0, strain: 0 }
      done.push({ ...l, cost: l.cost + s.cost, minutes: l.minutes + s.minutes, strain: l.strain + s.strain, back: b })
    }
  }
  return { labels: pareto(done), explored }
}

function stayFrontier(trip: Trip): (Vec & { stays: (StayOffer | null)[] })[] {
  let acc: (Vec & { stays: (StayOffer | null)[] })[] = [{ cost: 0, minutes: 0, strain: 0, stays: [] }]
  for (const s of trip.stops) {
    const choices = s.locked || (s.stay && !invented(s.stay)) || trip.paid.includes(`stay-${s.id}`) ? [s.stay] : ([1, 2, 3] as const).map((tier) => pickStay(trip, s.cityId, tier))
    acc = pareto(acc.flatMap((a) => choices.map((c) => ({ cost: a.cost + (c ? Math.ceil(trip.travelers.length / c.capacity) * s.nights * (c.nightly.amount + (c.mandatoryFees?.amount ?? 0)) : 0), minutes: 0, strain: a.strain + (c ? (5 - c.comfort) * s.nights * 0.5 : 0), stays: [...a.stays, c] }))))
  }
  return acc
}

/** Hours between 09:00 and 21:00 spent in the destinations and not on the way. */
export const usableHours = (trip: Trip) => Math.round(stopSchedule(trip).reduce((s, x) => s + Math.max(0, x.nights - 1) * 720 + Math.max(0, 1260 - Math.max(540, x.from)) + Math.max(0, Math.min(1260, x.until) - 540), 0) / 60)

export function metrics(trip: Trip, rates: Rates): Metrics {
  const f = trip.flight, legMin = trip.legs.reduce((s, l) => s + l.minutes, 0)
  const minutes = (f ? totalMinutes(f) : 0) + legMin
  const b = budget(trip, rates)
  return {
    total: b.total.amount, real: b.real.amount, unknowns: b.unknowns.length, minutes, connections: (f ? connections(f) : 0) + trip.legs.reduce((s, l) => s + l.transfers, 0), stayChanges: Math.max(0, trip.stops.length - 1), stops: trip.stops.length,
    freeHours: usableHours(trip), overnight: f ? flightDates(f).filter((x) => x.depart.date !== x.arrive.date).length : 0, km: Math.round(trip.legs.reduce((s, l) => s + l.km, 0)),
    strain: Math.round((f ? connections(f) * 2 + (f.selfTransfer ? 3 : 0) : 0) + trip.legs.reduce((s, l) => s + legStrain(l), 0) + trip.stops.reduce((s, x) => s + (x.stay ? (5 - x.stay.comfort) * x.nights * 0.5 : 0), 0)), conflicts: conflicts(trip).filter((c) => c.severity === 'error').length,
  }
}

/** After the dates move, reorders each broken day and moves what still clashes to a free slot. Locked activities never move; nothing is dropped. */
export function settle(trip: Trip): Trip {
  let t = trip
  const broken = () => conflicts(t).filter((c) => c.severity === 'error' && c.itemId)
  for (const key of new Set(broken().map((c) => `${c.stopId}|${c.day}`))) { const [id, day] = key.split('|'); t = optimizeDay(t, id, +day)?.trip ?? t }
  for (const id of new Set(broken().map((c) => c.itemId!))) {
    const item = t.items.find((i) => i.id === id)!, slot = held(item) ? null : freeSlot(t, item.stopId, item, item.category === 'restaurant' ? { start: item.start < 960 ? 690 : 1080 } : undefined)
    if (slot) t = { ...t, items: t.items.map((i) => (i.id === id ? { ...i, ...slot } : i)) }
  }
  return t
}

export function optimizeTrip(trip: Trip, rates: Rates, custom?: Weights): OptimizeReport {
  const t0 = performance.now()
  const assumptions: Msg[] = [
    ['Exact search over estimated flights, estimated ground legs and three stay levels per city. Good for comparing routes and pace, not for choosing what to buy.'],
    ['Connections between cities are priced for the departure date of the trip.'],
  ]
  if (!trip.stops.length) return { status: 'infeasible', ms: 0, explored: 0, frontier: [], alternatives: [], assumptions, relax: [], reason: ['Add at least one destination first'] }
  // shortcut: exact up to 9 stops (512 sets), switch to beam search beyond that
  if (trip.stops.length > 9) return { status: 'infeasible', ms: 0, explored: 0, frontier: [], alternatives: [], assumptions, relax: [], reason: ['Route optimization handles up to 9 destinations'] }
  const { labels, explored } = routeFrontier(trip)
  const stays = stayFrontier(trip)
  const all = pareto(labels.flatMap((l) => stays.map((s) => ({ ...l, cost: l.cost + s.cost, strain: l.strain + s.strain, stays: s.stays }))))
  type Option = (typeof all)[number]

  const q = flightSearchFor(trip)
  const build = (o: Option, strategy: Strategy): Trip => {
    const stops = o.order.map((i) => ({ ...trip.stops[i], stay: o.stays[i] }))
    let flight = trip.flight
    if (o.out && q) {
      const slices = [{ ...q.slices[0], to: airportOf(trip, stops[0].cityId) }]
      if (o.back) slices.push({ ...q.slices[1], from: airportOf(trip, stops.at(-1)!.cityId) })
      flight = assemble(o.back ? [o.out, o.back] : [o.out], { ...q, slices })
    }
    const next: Trip = { ...trip, id: uid('trip'), name: `${trip.name.replace(/ · [^·]*$/, '')} · ${strategy}`, stops, legs: o.legs, flight, updatedAt: new Date().toISOString() }
    try { return fitNights(next) } catch { return next }
  }
  const done = (r: Partial<OptimizeReport>): OptimizeReport => ({ status: 'optimal', ms: Math.round(performance.now() - t0), explored, frontier: all.map(({ cost, minutes, strain }) => ({ cost, minutes, strain })), alternatives: [], assumptions, relax: [], ...r })
  if (!all.length) return done({ status: 'infeasible', reason: ['No order of destinations respects every locked item'] })

  const price = (o: Option) => budget(build(o, 'balanced'), rates).total.amount
  const cheapest = all[0]
  const floor = price(cheapest)
  let pool = all
  if (trip.budgetStrict) {
    if (floor > trip.budget.amount) return done({ status: 'infeasible', reason: ['Even the cheapest plan found is above your strict budget'], relax: relaxations(trip, rates, floor) })
    pool = all.filter((o) => o === cheapest || price(o) <= trip.budget.amount)
  } else if (floor > trip.budget.amount) assumptions.push(['No plan found fits the budget, so the closest ones are shown'])

  const range = (k: keyof Vec) => { const v = pool.map((o) => o[k]); const lo = Math.min(...v), hi = Math.max(...v); return (x: number) => (hi > lo ? (x - lo) / (hi - lo) : 0) }
  const nc = range('cost'), nt = range('minutes'), ns = range('strain')
  const affordable = trip.budget.amount ? pool.filter((o) => price(o) <= trip.budget.amount) : pool
  const pick = (w: Weights, from = pool) => from.reduce((a, b) => { const f = (o: Option) => w.cost * nc(o.cost) + w.time * nt(o.minutes) + w.comfort * ns(o.strain); return f(b) < f(a) - 1e-12 ? b : a })
  // Stays do not change the hours, so each route is measured once
  const hours = new Map<string, number>(), free = (o: Option) => { const k = JSON.stringify([o.order, o.legs.map((l) => l.mode), o.out?.kind, o.back?.kind]); if (!hours.has(k)) hours.set(k, usableHours(build(o, 'immersive'))); return hours.get(k)! }
  const immersive = (from: Option[]) => { const top = Math.max(...from.map(free)); return pick({ cost: 1, time: 1e-3, comfort: 0.2 }, from.filter((o) => free(o) === top)) }
  const chosen: [Strategy, Option][] = custom ? [['custom', pick(custom)]] : [
    ['balanced', pick({ cost: 1, time: 1, comfort: 1 }, affordable.length ? affordable : pool)], ['cheapest', pick({ cost: 1, time: 1e-3, comfort: 1e-3 })], ['fastest', pick({ cost: 1e-3, time: 1, comfort: 1e-3 })], ['comfort', pick({ cost: 0.05, time: 0.05, comfort: 1 })], ['immersive', immersive(affordable.length ? affordable : pool)],
  ]
  const seen = new Set<Option>()
  const now = metrics(trip, rates)
  const alternatives = chosen.filter(([, o]) => !seen.has(o) && seen.add(o)).map(([strategy, o]): Alternative => { const t = settle(build(o, strategy)), m = metrics(t, rates); return { strategy, trip: t, metrics: m, why: explain(trip, now, t, m) } })
  return done({ alternatives })
}

function relaxations(trip: Trip, rates: Rates, floor: number): Relaxation[] {
  const over = floor - trip.budget.amount, out: Relaxation[] = []
  const step = 10 ** Math.max(2, String(trip.budget.amount).length - 2)
  out.push({ msg: ['Raise the budget by {money}', { money: `${Math.ceil(over / step) * step}` }], command: 'updateTripConstraints', args: { budget: Math.ceil(floor / step) * step / 10 ** digits(trip.budget.currency) } })
  if (trip.stops.length > 1) for (const s of trip.stops) {
    try {
      let t = removeStop(trip, s.id)
      t = fitNights({ ...t, flight: flightHeld(t) ? t.flight : (quoteFlights(t).at(-1) ?? null) })
      const saves = budget(trip, rates).total.amount - budget(t, rates).total.amount
      if (saves > 0) out.push({ msg: ['Skip {city}, saving about {money}', { city: city(s.cityId).name, money: `${saves}` }], command: 'removeDestination', args: { stopId: s.id } })
    } catch { /* locked stops are not offered for removal */ }
  }
  const nightly = trip.stops.reduce((s, x) => { const c = city(x.cityId); return s + (pickStay(trip, x.cityId, 1).nightly.amount + (c.food * trip.foodLevel + c.transit * 100) * trip.travelers.length) * x.nights }, 0) / trip.stops.reduce((s, x) => s + x.nights, 0)
  const cut = Math.ceil(over / nightly)
  if (trip.days - cut > trip.stops.length + 1) out.push({ msg: ['Shorten the trip by {n} days', { n: cut }], command: 'updateTripConstraints', args: { days: trip.days - cut } })
  return out
}

/** Plain-language differences, computed from the two plans and nothing else. */
export function explain(a: Trip, ma: Metrics, b: Trip, mb: Metrics): Msg[] {
  const out: Msg[] = [], money = mb.total - ma.total, hours = Math.round((mb.minutes - ma.minutes) / 60)
  if (money) out.push([money < 0 ? '{money} less than your current plan' : '{money} more than your current plan', { money: `${Math.abs(money)}` }])
  if (hours) out.push([hours < 0 ? '{n}h less in transit' : '{n}h more in transit', { n: Math.abs(hours) }])
  if (mb.connections !== ma.connections) out.push([mb.connections < ma.connections ? '{n} fewer connections' : '{n} more connections', { n: Math.abs(mb.connections - ma.connections) }])
  if (mb.freeHours !== ma.freeHours) out.push([mb.freeHours > ma.freeHours ? '{n}h more at your destinations' : '{n}h less at your destinations', { n: Math.abs(mb.freeHours - ma.freeHours) }])
  const level = (t: Trip) => t.stops.reduce((s, x) => s + (x.stay?.comfort ?? 3) * x.nights, 0) / Math.max(1, t.stops.reduce((s, x) => s + x.nights, 0)), lift = level(b) - level(a)
  if (Math.abs(lift) >= 0.3) out.push([lift > 0 ? 'More comfortable places to stay' : 'Simpler places to stay'])
  if (b.flight?.selfTransfer && !a.flight?.selfTransfer) out.push(['Requires a self-transfer at your own risk'])
  const order = (t: Trip) => t.stops.map((s) => city(s.cityId).name).join(' → ')
  if (order(a) !== order(b)) out.push(['Visits {order}', { order: order(b) }])
  if (!out.length) out.push(['Matches your current plan on cost, time and connections'])
  return out
}

// ---------------------------------------------------------------- days
type Slot = { item: Item; windows: [number, number][] }
/** Exact ordering of a day (up to 9 activities) by branch and bound: least travel, then earliest finish. null when nothing fits. */
export function orderDay(items: Item[], start: { lat: number; lon: number } | null, c: City, day: number, lo: number, hi: number): Item[] | null {
  if (items.length > 9) return null
  const slots: Slot[] = items.map((item) => {
    const open = visitWindows(item, day)
    const meal: [number, number][] = item.category !== 'restaurant' ? [[0, 1440]] : item.start < 960 ? [[690, 930]] : [[1080, 1350]]
    const base = open ?? [[0, 1440]]
    return { item, windows: held(item) ? [[item.start, item.start + item.minutes]] : meal.flatMap(([a, b]) => base.map(([x, y]): [number, number] => [Math.max(a, x), Math.min(b, y)])).filter(([a, b]) => b - a >= item.minutes) }
  })
  let best: { travel: number; end: number; plan: Item[] } | null = null
  const visit = (left: Slot[], at: { lat: number; lon: number } | null, t: number, travel: number, plan: Item[]) => {
    if (best && (travel > best.travel || (travel === best.travel && t >= best.end))) return
    if (!left.length) { best = { travel, end: t, plan }; return }
    for (const s of left) {
      const { item } = s
      const here = item.lat !== undefined && item.lon !== undefined ? { lat: item.lat, lon: item.lon } : null
      const move = at && here ? approxHop(at, here, c).minutes : 0
      const window = s.windows.find(([a, b]) => Math.max(a, Math.ceil((t + move) / 5) * 5) + item.minutes <= b)
      if (!window) continue
      const begin = Math.max(window[0], Math.ceil((t + move) / 5) * 5)
      if (begin + item.minutes > hi || (held(item) && begin !== item.start)) continue
      visit(left.filter((x) => x !== s), here ?? at, begin + item.minutes, travel + move, [...plan, { ...item, start: begin }])
    }
  }
  visit(slots, start, lo, 0, [])
  return (best as { plan: Item[] } | null)?.plan ?? null
}

export function optimizeDay(trip: Trip, stopId: string, day: number): { trip: Trip; saved: number } | null {
  const s = stopSchedule(trip).find((x) => x.stop.id === stopId)
  if (!s) return null
  const cost = (t: Trip) => hops(t, stopId).filter((h) => h.day === day).reduce((a, h) => a + h.minutes, 0)
  const plan = orderDay(dayItems(trip, stopId, day), s.stop.stay, s.city, weekday(addDays(s.arrive, day)), Math.max(540, day === 0 ? s.from : 0), day === s.nights ? s.until : 1410)
  if (!plan) return null
  const byId = new Map(plan.map((i) => [i.id, i]))
  const next = { ...trip, updatedAt: new Date().toISOString(), items: trip.items.map((i) => byId.get(i.id) ?? i) }
  return { trip: next, saved: cost(trip) - cost(next) }
}

const LIKES: Record<string, Interest[]> = {
  museum: ['culture', 'history'], palace: ['history', 'culture'], castle: ['history', 'romantic'], 'historic site': ['history', 'culture'], temple: ['culture', 'history'], shrine: ['culture', 'history'], church: ['culture', 'history'], mosque: ['culture', 'history'], monument: ['history'],
  park: ['nature', 'family', 'romantic'], garden: ['nature', 'romantic'], beach: ['beach'], lake: ['nature', 'romantic'], waterfall: ['nature', 'adventure'], mountain: ['mountain', 'adventure', 'nature'], market: ['food', 'shopping'], street: ['shopping', 'urban', 'nightlife'], square: ['urban'], viewpoint: ['urban', 'romantic'], bridge: ['urban'], 'theme park': ['family', 'adventure'], zoo: ['family'], aquarium: ['family'], theatre: ['culture', 'nightlife'], 'opera house': ['culture', 'romantic'],
}
export const appeal = (p: Place, interests: Interest[]) => Math.log(p.rank) + (LIKES[p.category]?.filter((x) => interests.includes(x)).length ?? 0) * 0.7 + (p.hours ? 0.15 : 0)

/** Heuristic: fills each free day with nearby, open, high-interest places, ordering every day exactly. Existing activities stay where they are. */
export function planStop(trip: Trip, stopId: string, perDay = 3, only?: number): Trip {
  const s = stopSchedule(trip).find((x) => x.stop.id === stopId)
  if (!s) return trip
  const used = new Set([...trip.items.map((i) => i.placeId), ...trip.rejected])
  const pool = places.filter((p) => p.cityId === s.city.id && !used.has(p.id) && !(trip.stepFree && p.wheelchair === 'no')).sort((a, b) => appeal(b, trip.interests) - appeal(a, trip.interests))
  const food = restaurants.filter((r) => r.cityId === s.city.id && !used.has(r.id))
  let items = trip.items
  for (let day = 0; day <= s.nights; day++) {
    const lo = Math.max(570, day === 0 ? s.from : 0), hi = day === s.nights ? s.until : 1320, wd = weekday(addDays(s.arrive, day))
    if (hi - lo < 120 || (only !== undefined && day !== only)) continue
    const kept = items.filter((i) => i.stopId === stopId && i.day === day)
    let plan = kept
    const wanted = Math.min(perDay, Math.max(1, Math.floor((hi - lo) / 210)))
    const attempt = (p: Place | Restaurant, start = 0) => orderDay([...plan.map((i) => (kept.includes(i) ? { ...i, locked: true } : i)), { ...itemFrom(p, stopId, day, start) }], s.stop.stay, s.city, wd, lo, hi)
    while (plan.filter((i) => i.category !== 'restaurant').length < wanted && pool.length) {
      const near = plan.find((i) => i.lat !== undefined) as { lat: number; lon: number } | undefined
      const ranked = pool.slice(0, 24).map((p) => ({ p, v: appeal(p, trip.interests) - (near ? distanceKm(near, p) * 0.32 : 0) })).sort((a, b) => b.v - a.v)
      let added = false
      for (const { p } of ranked) { const next = attempt(p); if (next) { plan = next; pool.splice(pool.indexOf(p), 1); added = true; break } }
      if (!added) break
    }
    for (const [start, from, until] of [[750, 780, 870], [1140, 1170, 1200]]) {
      if (lo > from - 60 || hi < until || !food.length || plan.some((i) => i.category === 'restaurant' && (i.start < 960) === (start < 960))) continue
      const before = plan.filter((i) => i.lat !== undefined && i.start <= start).at(-1)
      const anchor = before ? { lat: before.lat!, lon: before.lon! } : (s.stop.stay ?? s.city)
      const nearest = food.toSorted((a, b) => distanceKm(anchor, a) - distanceKm(anchor, b)).slice(0, 8)
      for (const r of nearest) { const next = attempt(r, start); if (next) { plan = next; food.splice(food.indexOf(r), 1); break } }
    }
    const original = new Map(kept.map((i) => [i.id, i]))
    items = [...items.filter((i) => !(i.stopId === stopId && i.day === day)), ...plan.map((i) => original.get(i.id) ?? i)]
  }
  return { ...trip, items, updatedAt: new Date().toISOString() }
}

// ---------------------------------------------------------------- where should I stay
export type StayScore = { stay: StayOffer; stayCents: number; mobilityCents: number; adjustedCents: number; minutesPerDay: number; walkShare: number; airportKm: number; foodNearby: number }
/** Whole-stay cost including the local transport the actual itinerary would need from each property. */
export function scoreStays(trip: Trip, stopId: string, offers: StayOffer[]): StayScore[] {
  const stop = trip.stops.find((s) => s.id === stopId)!, c = city(stop.cityId), party = trip.travelers.length, air = gateway(c)
  const eats = restaurants.filter((r) => r.cityId === c.id)
  return offers.map((stay): StayScore => {
    const h = hops(trip, stopId, stay), activeDays = Math.max(1, new Set(h.map((x) => x.day)).size)
    const mobility = h.length ? h.reduce((s, x) => s + x.cents, 0) * party : c.transit * 100 * party * stop.nights
    const cost = Math.ceil(party / stay.capacity) * stop.nights * (stay.nightly.amount + (stay.mandatoryFees?.amount ?? 0))
    return {
      stay, stayCents: cost, mobilityCents: mobility, adjustedCents: cost + mobility, minutesPerDay: Math.round(h.reduce((s, x) => s + x.minutes, 0) / activeDays), walkShare: h.length ? h.filter((x) => x.mode === 'walk').length / h.length : 0,
      airportKm: Math.round(distanceKm(stay, airports[air.code]) * 1.3), foodNearby: eats.filter((r) => distanceKm(r, stay) < 0.6).length,
    }
  }).sort((a, b) => a.adjustedCents - b.adjustedCents)
}
