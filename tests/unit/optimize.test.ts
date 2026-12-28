import { describe, expect, test } from 'vitest'
import { budget } from '../../src/domain/budget.ts'
import { execute } from '../../src/domain/commands.ts'
import { optimizeDay, optimizeTrip, orderDay, pareto, planStop, routeFrontier, scoreStays, settle } from '../../src/domain/optimize.ts'
import { demoSlice, demoStays, hasPlace, invented, partyCents, seeded } from '../../src/domain/providers.ts'
import { addDays, isOpen, openOn, weekday } from '../../src/domain/time.ts'
import { approxHop, conflicts, dayItems, legOptions, stopSchedule } from '../../src/domain/trip.ts'
import type { Leg, Trip } from '../../src/domain/types.ts'
import { city, gateway, placeById, places, restaurantById } from '../../src/domain/world.ts'
import { activity, bare, plan, rates } from './fixtures.ts'

type V = { cost: number; minutes: number; strain: number }
const key = (v: V) => `${v.cost}|${v.minutes}|${v.strain.toFixed(6)}`
const legStrain = (l: Leg) => ({ train: 1, ferry: 1.5, bus: 1.5, drive: 1.5, flight: 2.5 })[l.mode] + l.transfers + l.minutes / 240

/** Independent check: every order, every leg, every flight, with no pruning. */
function bruteForce(trip: Trip): V[] {
  const home = gateway(city(trip.originId)).code, end = addDays(trip.start, trip.days - 1), all: V[] = []
  const permutations = (l: number[]): number[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => permutations(l.toSpliced(i, 1)).map((r) => [x, ...r])))
  for (const order of permutations(trip.stops.map((_, i) => i))) {
    const c = order.map((i) => trip.stops[i].cityId)
    let acc: V[] = [{ cost: 0, minutes: 0, strain: 0 }]
    for (let i = 1; i < c.length; i++) { const o = legOptions(c[i - 1], c[i], trip.start); acc = acc.flatMap((a) => o.map((l) => ({ cost: a.cost + l.price.amount * (l.perPerson ? trip.travelers.length : 1), minutes: a.minutes + l.minutes, strain: a.strain + legStrain(l) }))) }
    for (const s of [demoSlice(home, gateway(city(c[0])).code, trip.start), demoSlice(gateway(city(c.at(-1)!)).code, home, end)]) acc = acc.flatMap((a) => s.map((o) => ({ cost: a.cost + partyCents(o.cents, trip.travelers.length, 0, trip.cabin, 2), minutes: a.minutes + o.slice.minutes, strain: a.strain + o.stops * 2 + (o.overnight ? 3 : 0) })))
    all.push(...acc)
  }
  return pareto(all)
}

describe('route optimizer', () => {
  test('the frontier equals an exhaustive search', () => {
    for (const text of ['Bogotá to Tokyo, Kyoto and Osaka for 15 days with $3,500', 'From Bogotá to Madrid, Paris and Rome for 14 days with $4,000', 'From Madrid to Lisbon, Paris, Rome and Berlin for 16 days with $4,000 for 2 people']) {
      const t = bare(text)
      expect(routeFrontier(t).labels.map(key).sort(), text).toEqual(bruteForce(t).map(key).sort())
    }
  })
  test('no kept plan is beaten by another', () => {
    const f = optimizeTrip(plan(), rates).frontier
    for (const a of f) expect(f.some((b) => b !== a && b.cost <= a.cost && b.minutes <= a.minutes && b.strain <= a.strain)).toBe(false)
  })
  test('each strategy is the best at what it names, and all keep the budget arithmetic', () => {
    const r = optimizeTrip(plan(), rates), of = (s: string) => r.alternatives.find((a) => a.strategy === s)!
    expect(r.status).toBe('optimal')
    for (const a of r.alternatives) {
      expect(of('cheapest').metrics.total).toBeLessThanOrEqual(a.metrics.total)
      expect(of('fastest').metrics.minutes).toBeLessThanOrEqual(a.metrics.minutes)
      expect(a.metrics.total).toBe(budget(a.trip, rates).total.amount)
      expect(a.trip.stops.map((s) => s.id).sort()).toEqual(plan().stops.map(() => expect.any(String)))
    }
    expect(of('balanced').metrics.total).toBeLessThanOrEqual(350000) // a plan inside the budget exists, so it is preferred
  })
  test('locked stops, flights and connections survive', () => {
    const t = plan(), x: Trip = { ...t, flightLocked: true, stops: t.stops.map((s, i) => (i === 1 ? { ...s, locked: true } : s)) }
    for (const a of optimizeTrip(x, rates).alternatives) { expect(a.trip.stops[1]).toEqual(x.stops[1]); expect(a.trip.flight).toEqual(x.flight) }
    const legLocked: Trip = { ...t, legs: t.legs.map((l, i) => (i ? l : { ...l, locked: true })) }
    for (const { order, legs } of routeFrontier(legLocked).labels) { expect(order.indexOf(1)).toBe(order.indexOf(0) + 1); expect(legs[order.indexOf(0)].mode).toBe(t.legs[0].mode) }
  })
  test('an impossible strict budget is reported with ways out that work', () => {
    const t: Trip = { ...plan(), budget: { amount: 90000, currency: 'USD' }, budgetStrict: true }, r = optimizeTrip(t, rates)
    expect(r.status).toBe('infeasible'); expect(r.alternatives).toEqual([]); expect(r.reason).toBeDefined()
    const raise = r.relax.find((x) => x.command === 'updateTripConstraints' && 'budget' in x.args)!
    expect(optimizeTrip(execute('updateTripConstraints', raise.args, { trip: t, saved: [], rates, actor: 'user' }).trip!, rates).status).toBe('optimal')
  })
  test('a strict budget filters every alternative', () => {
    for (const a of optimizeTrip({ ...plan(), budgetStrict: true }, rates).alternatives) expect(a.metrics.total).toBeLessThanOrEqual(350000)
  })
  test('the same input always gives the same answer', () => {
    const t = plan(), f = () => optimizeTrip(t, rates).alternatives.map((a) => [a.strategy, a.metrics])
    expect(f()).toEqual(f())
  })
  test('nine cities finish quickly and ten are declined honestly', () => {
    const nine = bare('From Bogotá to Madrid, Paris, Rome, Berlin, Vienna, Prague, Budapest, Amsterdam and London for 40 days with $9,000')
    expect(nine.stops.length).toBe(9)
    const r = optimizeTrip(nine, rates)
    expect(r.status).toBe('optimal'); expect(r.ms).toBeLessThan(8000)
    expect(optimizeTrip({ ...nine, stops: [...nine.stops, { ...nine.stops[0], id: 'x', cityId: 'lisbon' }] }, rates).status).toBe('infeasible')
  }, 20_000)
})

describe('days', () => {
  const t = bare(), c = city('tokyo'), hotel = t.stops[0].stay!
  test('the order is the shortest of all orders', () => {
    const rnd = seeded('days')
    for (let n = 0; n < 12; n++) {
      const items = Array.from({ length: 5 }, (_, i) => activity(t.stops[0].id, 1, 600, { title: `${n}-${i}`, minutes: 40, lat: c.lat + (rnd() - 0.5) * 0.1, lon: c.lon + (rnd() - 0.5) * 0.1 }))
      const travel = (l: typeof items) => l.reduce((s, x, i) => s + approxHop(i ? (l[i - 1] as { lat: number; lon: number }) : hotel, x as { lat: number; lon: number }, c).minutes, 0)
      const all = (l: typeof items): (typeof items)[] => (l.length < 2 ? [l] : l.flatMap((x, i) => all(l.toSpliced(i, 1)).map((r) => [x, ...r])))
      expect(travel(orderDay(items, hotel, c, 1, 540, 1410)!)).toBe(Math.min(...all(items).map(travel)))
    }
  })
  test('locked times hold and an impossible day returns nothing', () => {
    const s = t.stops[0].id, fixed = activity(s, 1, 720, { title: 'Lunch', locked: true }), others = [activity(s, 1, 600, { title: 'a' }), activity(s, 1, 600, { title: 'b' })]
    expect(orderDay([...others, fixed], hotel, c, 1, 540, 1410)!.find((i) => i.title === 'Lunch')!.start).toBe(720)
    expect(orderDay([activity(s, 1, 600, { minutes: 900 }), activity(s, 1, 600, { title: 'b', minutes: 900 })], hotel, c, 1, 540, 1410)).toBeNull()
  })
  test('filled days respect opening hours, never repeat a place and keep what was there', () => {
    const own = activity(t.stops[0].id, 1, 840, { title: 'Dentist', minutes: 90 }), full = planStop({ ...t, items: [own] }, t.stops[0].id), s = stopSchedule(full)[0]
    expect(full.items.find((i) => i.id === own.id)).toEqual(own)
    for (const i of full.items) if (i.placeId) { const o = openOn(placeById.get(i.placeId)?.hours ?? restaurantById.get(i.placeId)?.hours, weekday(addDays(s.arrive, i.day))); expect(isOpen(o, i.start, i.minutes), i.title).not.toBe(false) }
    expect(conflicts(full).filter((x) => x.severity === 'error')).toEqual([])
  })
  test('reordering a day never adds travel', () => { const x = plan(), r = optimizeDay(x, x.stops[0].id, 1); expect(r!.saved).toBeGreaterThanOrEqual(0); expect(dayItems(r!.trip, x.stops[0].id, 1).length).toBe(dayItems(x, x.stops[0].id, 1).length) })
  test('settling after a change of dates keeps every activity and never moves a locked one', () => {
    const x = plan(), held = x.items.find((i) => i.stopId === x.stops[1].id)!, moved = { ...x, stops: [x.stops[1], x.stops[0], x.stops[2]], items: x.items.map((i) => (i.id === held.id ? { ...i, locked: true } : i)) }, r = settle(moved)
    expect(r.items.map((i) => i.id).sort()).toEqual(x.items.map((i) => i.id).sort())
    expect(r.items.find((i) => i.id === held.id)!.start).toBe(held.start)
  })
})

describe('where to stay', () => {
  test('the adjusted cost adds the transport this itinerary needs', () => {
    const t = plan(), list = scoreStays(t, t.stops[0].id, places.filter((p) => p.cityId === 'tokyo').slice(0, 6).map((p, i) => ({ ...demoStays(city('tokyo'))[1], id: `real-${i}`, lat: p.lat, lon: p.lon })))
    expect(list.map((s) => s.adjustedCents)).toEqual(list.map((s) => s.adjustedCents).toSorted((a, b) => a - b))
    for (const s of list) expect(s.adjustedCents).toBe(s.stayCents + s.mobilityCents)
    expect(new Set(list.map((s) => s.mobilityCents)).size).toBeGreaterThan(1)
  })
  test('a place the traveller chose is never swapped by a cheaper estimate', () => {
    const t = plan(), mine = { ...t.stops[0].stay!, id: 'own-1', name: 'My hotel', source: { ...t.stops[0].stay!.source, dataType: 'user' as const } }
    for (const a of optimizeTrip({ ...t, stops: t.stops.map((s, i) => (i ? s : { ...s, stay: mine })) }, rates).alternatives) expect(a.trip.stops.find((s) => s.id === t.stops[0].id)!.stay).toEqual(mine)
  })
  test('an estimated stay never pretends to be a place', () => { for (const s of demoStays(city('kyoto'))) { expect(invented(s)).toBe(true); expect(hasPlace(s)).toBe(false); expect(s.near).toBeUndefined(); expect(s.source.dataType).toBe('estimated') } })
})
