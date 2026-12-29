import { describe, expect, test } from 'vitest'
import { budget } from '../../src/domain/budget.ts'
import { diffTrips, execute, fixAll, interpretEdit, whatIfs } from '../../src/domain/commands.ts'
import { toIcs } from '../../src/domain/export.ts'
import { metrics, optimizeTrip, settle } from '../../src/domain/optimize.ts'
import { parseRequest } from '../../src/domain/planner.ts'
import { flightDates, invented, standing } from '../../src/domain/providers.ts'
import { conflicts, days, delay, flightHeld, flightSearchFor, stayTerms, stopSchedule, withOwnFlight, withStops } from '../../src/domain/trip.ts'
import type { StayOffer, Trip } from '../../src/domain/types.ts'
import { bare, NOW, plan, rates } from './fixtures.ts'

const ctx = (trip: Trip) => ({ trip, saved: [], rates, actor: 'user' as const })
const now = () => new Date().toISOString()
/** The trip with a hotel somebody really quoted in its first city. */
function booked(t = plan()): Trip {
  const s = stopSchedule(t)[0], stay: StayOffer = { ...s.stop.stay!, id: 'trivago-1', name: 'Real Hotel', mandatoryFees: null, source: { provider: 'trivago', retrievedAt: now(), dataType: 'live' }, quoted: stayTerms(t, s) }
  return { ...t, stops: t.stops.map((x, i) => (i ? x : { ...x, stay })) }
}
const lineOf = (t: Trip, id: string) => budget(t, rates).lines.find((l) => l.id === id)!

describe('a price holds only for what it was asked', () => {
  test('other dates, nights or travellers expire a hotel price and say so with a way out', () => {
    const t = booked(), id = `stay-${t.stops[0].id}`
    expect(lineOf(t, id).dataType).toBe('live'); expect(conflicts(t).some((c) => c.id.startsWith('price-'))).toBe(false)
    for (const args of [{ start: '2027-05-02' }, { travelers: 3 }]) {
      const next = execute('updateTripConstraints', args, ctx(t)).trip!; expect(diffTrips(t, next, rates).map(([m]) => m)).toContain('1 of your prices needs checking again')
      const c = conflicts(next).find((x) => x.id === `price-${t.stops[0].id}`)!
      expect(lineOf(next, id).dataType, JSON.stringify(args)).toBe('expired')
      expect(c.fix).toMatchObject({ command: 'openView', args: { panel: 'stay', stopId: t.stops[0].id } })
      expect(execute(c.fix!.command, c.fix!.args, ctx(next)).ui).toMatchObject({ type: 'openView', panel: 'stay' })
    }
    expect(lineOf(execute('setNights', { stopId: t.stops[0].id, nights: 9 }, ctx(t)).trip!, id).dataType).toBe('expired')
  })
  test('an expired price is not part of the real share', () => {
    const t = booked(), old = execute('updateTripConstraints', { travelers: 3 }, ctx(t)).trip!
    expect(budget(plan(), rates).real.amount).toBe(0); expect(budget(t, rates).real.amount).toBe(lineOf(t, `stay-${t.stops[0].id}`).money.amount); expect(budget(old, rates).real.amount).toBe(0)
  })
  test('a provider price is old after a day, a typed one is not', () => {
    const { quoted, ...stay } = booked().stops[0].stay!, terms = quoted!, ago = new Date(Date.now() - 2 * 864e5).toISOString()
    expect(standing({ ...stay, source: { ...stay.source, retrievedAt: ago } }, terms)).toBe('expired')
    expect(standing({ ...stay, source: { ...stay.source, retrievedAt: ago, dataType: 'user' } }, terms)).toBe('user')
    expect(standing({ ...stay, source: { ...stay.source, retrievedAt: ago, dataType: 'cached' } }, terms)).toBe('cached')
  })
  test('the automatic fixes do not loop on a price only a person can check', () => { const t = execute('updateTripConstraints', { travelers: 3 }, ctx(booked())).trip!; expect(conflicts(fixAll(ctx(t))).some((c) => c.id.startsWith('price-'))).toBe(true) })
  test('a cost nobody knows is unknown, never an estimate of zero', () => {
    for (const l of budget({ ...plan(), stops: plan().stops.map((s) => ({ ...s, stay: null })) }, rates).lines) if (l.unknown && !l.money.amount) expect(l.dataType, l.id).toBe('unknown')
  })
})

describe('what is decided stays decided', () => {
  test('a confirmed booking is never moved, dropped or swapped automatically', () => {
    const t = plan(), i = t.items.find((x) => x.stopId === t.stops[0].id && x.start > 600)!, x: Trip = { ...t, items: t.items.map((y) => (y.id === i.id ? { ...y, status: 'confirmed', start: 5 } : y)) }, start = (r: Trip) => r.items.find((y) => y.id === i.id)!.start
    expect(start(settle(x))).toBe(5); expect(start(fixAll(ctx(x)))).toBe(5)
    expect(conflicts(x).filter((c) => c.itemId === i.id).every((c) => !c.fix || c.fix.args.itemId !== i.id)).toBe(true)
    expect(() => execute('removeDestination', { stopId: t.stops[0].id }, ctx(x))).toThrow('confirmed booking')
    expect(() => execute('swapDays', { stopId: t.stops[0].id, a: i.day, b: i.day + 1 }, ctx(x))).toThrow('confirmed booking')
  })
  test('the optimizer never trades a real flight or a paid stay for an estimate', () => {
    const t = plan(), real: Trip = { ...t, flight: { ...t.flight!, id: 'kiwi-1', source: { ...t.flight!.source, dataType: 'live', retrievedAt: now() } }, paid: [`stay-${t.stops[1].id}`] }
    expect(flightHeld(real)).toBe(true); expect(flightHeld(t)).toBe(false)
    const { alternatives } = optimizeTrip(real, rates)
    expect(alternatives.length).toBeGreaterThan(0)
    for (const a of alternatives) { expect(a.trip.flight).toEqual(real.flight); expect(a.trip.stops.find((s) => s.id === t.stops[1].id)!.stay).toEqual(t.stops[1].stay) }
  })
})

describe('clocks', () => {
  const t = bare('From Bogota to Dubai and Singapore for 12 days with $6000')
  test('a connection between time zones lands on the wall clock of the arrival city', () => {
    const [a, b] = stopSchedule(t), leg = t.legs[0], wall = leg.departMin + leg.minutes + 30 + 240 // Singapore is 4 hours ahead of Dubai
    expect(b.arrive > a.depart).toBe(wall >= 1440); expect(b.from).toBe(wall % 1440)
  })
  test('crossing the date line back can land before leaving, and nothing breaks', () => {
    const x = bare('From Bogota to Tokyo and Los Angeles for 12 days with $9000'), [a, b] = stopSchedule(x)
    expect(x.legs[0].mode).toBe('flight'); expect(b.arrive <= a.depart).toBe(true); expect(b.from).toBeGreaterThanOrEqual(0); expect(b.from).toBeLessThan(1440)
    expect(days(x).filter((d) => d.stopId).length).toBeGreaterThan(8)
  })
  test('a flight crosses midnight by its local clocks, not by UTC', () => {
    const f = plan().flight!, n = flightDates(f).filter((x) => x.depart.date !== x.arrive.date).length
    expect(metrics(plan(), rates).overnight).toBe(n)
  })
})

describe('the flight the traveller bought', () => {
  const t = plan(), q = flightSearchFor(t)!, price = { amount: 140000, currency: 'USD' }
  const times = [{ depart: `${q.slices[0].date}T22:10`, arrive: `${stopSchedule(t)[0].arrive}T14:05`, number: 'AV 1' }, { depart: `${q.slices[1].date}T17:00`, arrive: `${q.slices[1].date}T21:30` }]
  test('its hours decide the calendar and nothing prices it again', () => {
    const x = withOwnFlight(t, price, times), [first] = stopSchedule(x)
    expect(x.flight).toMatchObject({ price, source: { dataType: 'user' } }); expect(x.flightLocked).toBe(true)
    expect(first.from).toBe(14 * 60 + 5 + 90)
    expect(days(x)[0].entries.find((e) => e.kind === 'flight')!).toMatchObject({ start: 22 * 60 + 10, label: ['Flight {a} to {b}', expect.anything()] })
    expect(toIcs(x)).not.toContain('estimated time'); expect(lineOf(x, 'flight').dataType).toBe('user')
  })
  test('other days move the trip with it', () => { const x = withOwnFlight(t, price, [{ depart: '2027-04-10T09:00', arrive: '2027-04-11T15:00' }, { depart: '2027-04-20T17:00', arrive: '2027-04-20T21:00' }]); expect([x.start, x.days]).toEqual(['2027-04-10', 11]); expect(conflicts(x).filter((c) => ['start-date', 'return-date'].includes(c.id))).toEqual([]) })
  test('without hours it keeps saying they are estimated', () => { const x = withOwnFlight(t, price); expect(days(x)[0].entries.find((e) => e.kind === 'flight')!.label[0]).toContain('estimated time'); expect(toIcs(x)).toContain('estimated time') })
  test('hours that cannot be are refused', () => { expect(() => withOwnFlight(t, price, [{ depart: '2027-04-10T09:00', arrive: '2027-04-09T15:00' }, times[1]])).toThrow('must land after') })
  test('a price for another party expires', () => { const x = execute('updateTripConstraints', { travelers: 2 }, ctx(withOwnFlight(t, price, times))).trip!; expect(lineOf(x, 'flight').dataType).toBe('expired'); expect(conflicts(x).some((c) => c.id === 'price-flight')).toBe(true) })
})

describe('something goes wrong on the way', () => {
  test('a late flight moves what it breaks, keeps bookings and still catches the flight home', () => {
    const t = plan(), x = execute('reportDelay', { target: 'flight-0', minutes: 1440 }, ctx(t)).trip!, [a] = stopSchedule(t), [b] = stopSchedule(x)
    expect(b.arrive > a.arrive).toBe(true); expect(conflicts(x).some((c) => c.id === 'return-date')).toBe(false)
    expect(x.items.length).toBe(t.items.length); expect(diffTrips(t, x, rates).length).toBeGreaterThan(0)
  })
  test('a late train delays only what comes after', () => { const t = plan(), x = delay(t, `leg-${t.stops[0].id}`, 180), a = stopSchedule(t), b = stopSchedule(x); expect(b[1].from - a[1].from).toBe(180); expect(b[0]).toMatchObject({ arrive: a[0].arrive, from: a[0].from }) })
  test('a closed place is replaced on the same day', () => {
    const t = plan(), i = t.items.find((y) => y.category !== 'restaurant' && y.day === 2)!, x = execute('replaceActivity', { itemId: i.id }, ctx(t)).trip!
    expect(x.items.some((y) => y.id === i.id)).toBe(false); expect(x.items.filter((y) => y.day !== i.day || y.stopId !== i.stopId)).toEqual(t.items.filter((y) => y.day !== i.day || y.stopId !== i.stopId))
  })
})

describe('reading people, trains and cabins', () => {
  const read = (s: string) => parseRequest(s, NOW)
  test.each([['2 adults and two kids to Rome for 7 days', 2, 2], ['4 people including 2 children to Rome for 7 days', 2, 2], ['dos adultos y dos niños a Roma 7 dias', 2, 2], ['Rome with my wife and a baby for 5 days', 2, 1], ['Rome for 5 days', 1, 0]])('%s', (s, adults, children) => { const c = read(s); expect([c.travelers, c.children]).toEqual([adults, children]) })
  test('a preferred way is used wherever it exists and it is said', () => {
    const s = 'From Bogota to Madrid, Barcelona, Paris, Amsterdam and Berlin by train for 21 days with $4000', c = read(s), t = bare(s)
    expect(c.prefer).toBe('train'); expect(c.assumptions.some(([m]) => m.startsWith('By train'))).toBe(true)
    expect(t.legs.filter((l) => l.mode === 'train').length).toBe(t.legs.length)
    for (const a of optimizeTrip(t, rates).alternatives) for (const [i, l] of a.trip.legs.entries()) if (l.mode !== 'train') expect(withStops({ ...t, legs: [] , stops: [] }, [a.trip.stops[i], a.trip.stops[i + 1]]).legs[0].mode).not.toBe('train')
  })
  test('refused trains are not taken as a wish', () => { const c = read('Madrid and Paris without trains for 8 days'); expect(c.prefer).toBeUndefined(); expect(c.unread).toContain('trains') })
  test('the cabin is read, and typed on an open trip it changes the search', () => {
    expect(bare('Tokyo in business class for 9 days').cabin).toBe('business')
    expect(interpretEdit('business class', ctx(plan()))!.edits).toEqual([{ command: 'updateTripConstraints', args: { cabin: 'business' } }])
    expect(interpretEdit('prefer trains', ctx(plan()))!.edits).toEqual([{ command: 'updateTripConstraints', args: { prefer: 'train' } }])
  })
})

describe('scenarios', () => {
  test('the immersive one has the most time there, and every total declares its real part', () => {
    const { alternatives } = optimizeTrip(plan('From Bogotá to Madrid, Paris and Rome for 14 days with $9,000'), rates), top = Math.max(...alternatives.map((a) => a.metrics.freeHours)), best = alternatives.find((a) => a.strategy === 'immersive')
    if (best) expect(best.metrics.freeHours).toBe(top)
    for (const a of alternatives) { expect(a.metrics.real).toBe(0); expect(invented(a.trip.flight)).toBe(true) }
  })
})

describe('a delay is always said', () => {
  test('even half an hour that moves nothing else', () => {
    const t = plan(), say = (target: string) => diffTrips(t, execute('reportDelay', { target, minutes: 30 }, ctx(t)).trip!, rates).map(([m]) => m)
    expect(say('flight-0')).toContain('The flight to {to} lands on {d} at {time}'); expect(say('flight-1')).toContain('The flight to {to} lands on {d} at {time}')
    expect(say(`leg-${t.stops[0].id}`)).toContain('{a} to {b}: {x} longer')
  })
})

describe('what if', () => {
  test('every question has an answer, and asking changes nothing', () => {
    const t = plan(), before = JSON.stringify(t), list = whatIfs(t)
    expect(list.length).toBeGreaterThan(8)
    for (const w of list) expect(diffTrips(t, execute(w.command, w.args, ctx(t)).trip!, rates).length, w.label[0]).toBeGreaterThan(0)
    expect(JSON.stringify(t)).toBe(before)
  })
  test('the train is offered only where it would change a connection', () => {
    const t = plan(), labels = (x: Trip) => whatIfs(x).map((w) => w.label[0])
    const train = execute('updateTripConstraints', { prefer: 'train' }, ctx(t)).trip!
    expect(labels(t).includes('By train')).toBe(train.legs.some((l, i) => l.mode !== t.legs[i].mode)); expect(labels(train)).not.toContain('By train')
  })
  test('another stay level never replaces the place someone chose', () => {
    const t = booked(), x = execute('updateTripConstraints', { stays: 'simple' }, ctx(t)).trip!
    expect(x.stops[0].stay).toEqual(t.stops[0].stay); expect(x.stops[1].stay!.comfort).toBeLessThan(t.stops[1].stay!.comfort)
  })
})

test('a proposal says what it costs before anything else', () => {
  const t = plan(), x = execute('updateTripConstraints', { days: t.days + 4, travelers: 2 }, ctx(t)).trip!, said = diffTrips(t, x, rates).map(([m]) => m)
  expect(said.length).toBeGreaterThan(6); expect(said[0]).toBe('Estimated total goes from {money} to {money2}')
})
