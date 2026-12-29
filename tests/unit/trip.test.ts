import { describe, expect, test } from 'vitest'
import { budget } from '../../src/domain/budget.ts'
import { fixAll, diffTrips, execute, interpretEdit, type Ctx } from '../../src/domain/commands.ts'
import { fromJson, migrate, toCsv, toGeoJson, toIcs, toJson } from '../../src/domain/export.ts'
import { createTrip, editIdeas, explore, IDEAS, parseRequest, EXAMPLES } from '../../src/domain/planner.ts'
import es from '../../src/web/es.ts'
import { flightDates } from '../../src/domain/providers.ts'
import { conflicts, days, endDate, freeSlot, LockedError, moveStop, PlanError, stopSchedule, withStops } from '../../src/domain/trip.ts'
import { Trip } from '../../src/domain/types.ts'
import { cities, cityPhoto, places } from '../../src/domain/world.ts'
import { activity, bare, JAPAN, NOW, plan, rates } from './fixtures.ts'

const ctx = (trip: Trip | null, actor: Ctx['actor'] = 'user'): Ctx => ({ trip, saved: [], rates, actor, now: NOW })
const run = (trip: Trip, name: string, args: object = {}, actor: Ctx['actor'] = 'user') => execute(name, args, ctx(trip, actor)).trip!
const errors = (t: Trip) => conflicts(t).filter((c) => c.severity === 'error')

describe('reading a request', () => {
  test('the Japan request, in English and in Spanish', () => {
    const en = parseRequest(JAPAN, NOW), es = parseRequest('Quiero viajar desde Bogotá a Japón por 15 días con un presupuesto de $3.500. Quiero visitar Tokio, Kioto y Osaka, comer increíble y conocer la cultura', NOW)
    for (const c of [en, es]) expect(c).toMatchObject({ intent: 'trip', originId: 'bogota', cityIds: ['tokyo', 'kyoto', 'osaka'], days: 15, budget: { amount: 350000, currency: 'USD' }, travelers: 1 })
    expect(en.interests).toEqual(expect.arrayContaining(['food', 'culture']))
    expect(en.assumptions.map((m) => m[0])).toContain('{n} traveller') // what was not said is declared
  })
  test('dates, party, currency and road trips', () => {
    expect(parseRequest('Madrid for 2 people in May, 10 days, €2,000', NOW)).toMatchObject({ start: '2027-05-10', travelers: 2, budget: { amount: 200000, currency: 'EUR' } })
    expect(parseRequest(EXAMPLES[3].prompt, NOW)).toMatchObject({ road: true, originId: 'zurich' })
    expect(parseRequest('Lima to Madrid and Rome, 12 days', NOW)).toMatchObject({ originId: 'lima', cityIds: ['madrid', 'rome'] })
    expect(parseRequest('Bogotá to Japan, 15 days, Tokyo and Kyoto', NOW)).toMatchObject({ originId: 'bogota', cityIds: ['tokyo', 'kyoto'] })
    expect(parseRequest('I may go to Rome for a week', NOW).days).toBe(7)
  })
  test.each([
    ['Roma del 3 al 12 de febrero', '2027-02-03', 10], ['Rome February 3 to 12', '2027-02-03', 10], ['Rome, 3-12 Feb', '2027-02-03', 10], ['París del 28 de enero al 5 de febrero', '2027-01-28', 9], ['Rome from Dec 30 until Jan 5', '2026-12-30', 7], ['Roma del 28 de diciembre de 2027 al 5 de enero', '2027-12-28', 9],
    ['Rome between 3 and 12 March 2028', '2028-03-03', 10], ['Rome 2027-02-03 to 2027-02-12', '2027-02-03', 10], ['Rome on 31 January, 5 days', '2027-01-31', 5], ['Roma del lunes 8 al viernes 12 de febrero', '2027-02-08', 5],
  ])('dates in "%s"', (text, start, days) => { expect(parseRequest(text, NOW)).toMatchObject({ start, days, unread: [] }) })
  test('dates that make no sense are said, not guessed', () => {
    expect(parseRequest('Roma del 12 al 3 de febrero', NOW).unread).toEqual(['12 al 3 de febrero']); expect(parseRequest('Rome on 30 February', NOW).unread).toEqual(['30 february'])
    expect(parseRequest('Rome in May', NOW).assumptions.map((m) => m[0])).toContain('You named only the month, so it starts {date}')
  })
  test('what is not wanted stays out', () => {
    for (const x of ['Rome, not Paris', 'Roma pero no París', 'Roma sin pasar por París ni Milán', 'Rome instead of Paris']) expect(parseRequest(x, NOW), x).toMatchObject({ cityIds: ['rome'], unread: [] })
    const italy = parseRequest('Italy but not Venice, 10 days', NOW); expect(italy.cityIds).not.toContain('venice'); expect(italy.excluded).toEqual(['venice'])
    const { excluded } = parseRequest('warm beaches but not Mexico', NOW); expect(explore({ originId: 'bogota', start: '2027-03-12', days: 10, travelers: 1, children: 0, budget: null, interests: ['beach'], excluded }, rates).some((x) => x.city.cc === 'MX')).toBe(false)
    expect(parseRequest('Rome without museums', NOW).interests).toEqual([]); expect(parseRequest('I have not been to Paris', NOW).cityIds).toEqual(['paris'])
  })
  test('what was not understood is said', () => {
    expect(parseRequest('Paris and Machu Picchu', NOW)).toMatchObject({ cityIds: ['paris', 'cusco'], unread: [] })
    expect(parseRequest('Paris and Atlantis', NOW)).toMatchObject({ cityIds: ['paris'], unread: ['Atlantis'] })
    expect(parseRequest('un viaje a Nara y Hakone de 5 días', NOW)).toMatchObject({ intent: 'explore', unread: ['Nara', 'Hakone'] })
    expect(parseRequest('15 people to Rome', NOW).unsupported).toContainEqual(['A trip holds up to 12 travellers'])
  })
  test('nothing ATLAS suggests typing contains a word it cannot read', () => {
    for (const x of [...EXAMPLES.map((e) => e.prompt), ...IDEAS]) for (const y of [x, es[x] ?? x]) expect(parseRequest(y, NOW).unread, y).toEqual([])
    const fill = (s: string, p: object = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k as keyof typeof p]))
    for (const trip of [plan(), plan('Naples and Rome for 10 days')]) for (const [m, p] of editIdeas(trip)) for (const y of [fill(m, p), fill(es[m], p)]) expect(interpretEdit(y, ctx(trip)), y).toMatchObject({ unread: [] })
  })
  test('unsupported wishes are stated instead of ignored', () => expect(parseRequest('Formula 1 weekend in Milan', NOW).unsupported.length).toBe(1))
  test('open questions become an exploration', () => expect(parseRequest('Find me the cheapest destinations from Bogotá', NOW).intent).toBe('explore'))
})

describe('building a trip', () => {
  test('the Japan trip fits its budget, has no conflicts and passes validation', () => {
    const t = plan(), b = budget(t, rates)
    expect(b.total.amount).toBeLessThanOrEqual(350000)
    expect(errors(t)).toEqual([])
    expect(Trip.safeParse(t).error).toBeUndefined()
    expect(t.stops.map((s) => s.cityId)).toEqual(['tokyo', 'kyoto', 'osaka'])
    expect(t.items.length).toBeGreaterThan(20)
  })
  test('activities always belong to a stop and no place repeats', () => {
    for (const e of EXAMPLES) {
      const t = plan(e.prompt), ids = new Set(t.stops.map((s) => s.id)), used = t.items.map((i) => i.placeId).filter(Boolean)
      expect(t.items.every((i) => ids.has(i.stopId)), e.name).toBe(true)
      expect(new Set(used).size, e.name).toBe(used.length)
      expect(errors(t), e.name).toEqual([])
    }
  })
  test('nights, flight dates and calendar agree across the date line', () => {
    const t = plan(), s = stopSchedule(t), f = flightDates(t.flight!)
    expect(s[0].arrive >= f[0].arrive.date).toBe(true)
    expect(s.at(-1)!.depart).toBe(f[1].depart.date)
    expect(days(t).at(-1)!.date).toBe(endDate(t))
    s.slice(1).forEach((x, i) => expect(x.arrive >= s[i].depart).toBe(true))
  })
  test('too few days for the cities is shown as a conflict, never hidden', () => {
    const t = createTrip({ ...parseRequest(JAPAN, NOW), days: 3 }, rates)
    expect(t.stops.length).toBe(3)
    expect(errors(t).map((e) => e.id)).toContain('return-date')
  })
  test('exploring respects region, warmth and flight time', () => {
    const list = explore({ originId: 'bogota', start: '2027-03-12', days: 10, travelers: 1, children: 0, budget: { amount: 200000, currency: 'USD' }, interests: ['beach'], region: 'Caribbean', maxFlightHours: 5, warm: true }, rates)
    expect(list.length).toBeGreaterThan(0)
    for (const x of list) { expect(['CU', 'DO']).toContain(x.city.cc); expect(x.hours).toBeLessThanOrEqual(5); if (x.hi !== undefined) expect(x.hi).toBeGreaterThanOrEqual(24) }
  })
})

describe('schedule conflicts', () => {
  const t = bare(), [tokyo] = t.stops, free = 2
  const withItems = (...items: ReturnType<typeof activity>[]) => ({ ...t, items })
  test('overlap, and a fix that really resolves it', () => {
    const x = withItems(activity(tokyo.id, free, 600, { title: 'A', minutes: 120 }), activity(tokyo.id, free, 660, { title: 'B' }))
    const [c] = errors(x)
    expect(c.id).toMatch(/^clash/)
    expect(errors(run(x, c.fix!.command, c.fix!.args))).toEqual([])
  })
  test('too little time to get from one place to the next', () => {
    const x = withItems(activity(tokyo.id, free, 600, { title: 'A', lat: 35.71, lon: 139.8 }), activity(tokyo.id, free, 665, { title: 'B', lat: 35.63, lon: 139.62 }))
    expect(conflicts(x).map((c) => c.id.split('-')[0])).toContain('gap')
  })
  test('before arrival, after departure and past the last night', () => {
    const last = t.stops.at(-1)!
    expect(errors(withItems(activity(tokyo.id, 0, 10)))[0].id).toMatch(/^early/)
    expect(errors(withItems(activity(last.id, last.nights, 1380)))[0].id).toMatch(/^leave/)
    expect(errors(withItems(activity(last.id, last.nights + 2, 600)))[0].id).toMatch(/^late/)
  })
  test('closed places are reported only when hours are known', () => {
    const p = places.find((x) => x.cityId === 'tokyo' && x.hours && /^\w\w.*\d\d:\d\d-\d\d:\d\d$/.test(x.hours))!
    const night = withItems(activity(tokyo.id, free, 180, { placeId: p.id, title: p.name }))
    expect(errors(night)[0].id).toMatch(/^shut/)
    const unknown = places.find((x) => x.cityId === 'tokyo' && !x.hours)!
    expect(errors(withItems(activity(tokyo.id, free, 180, { placeId: unknown.id })))).toEqual([])
  })
  test('nights that no longer match the return flight', () => {
    const x = run(t, 'setNights', { stopId: tokyo.id, nights: tokyo.nights + 2 })
    const c = errors(x).find((e) => e.id === 'return-date')!
    expect(errors(run(x, c.fix!.command, c.fix!.args)).some((e) => e.id === 'return-date')).toBe(false)
  })
  test('a free slot avoids everything already there', () => {
    const x = withItems(activity(tokyo.id, free, 540, { minutes: 600 })), at = freeSlot(x, tokyo.id, { minutes: 60, lat: 35.7, lon: 139.7 }, { day: free })!
    expect(at.start).toBeGreaterThanOrEqual(1140)
  })
})

describe('locks', () => {
  test('locked cities, activities and flights refuse to change', () => {
    const t = plan(), i = t.items[0]
    const locked = { ...t, stops: t.stops.map((s, k) => (k === 1 ? { ...s, locked: true } : s)), items: t.items.map((x) => (x.id === i.id ? { ...x, locked: true } : x)), flightLocked: true }
    expect(() => run(locked, 'removeDestination', { stopId: t.stops[1].id })).toThrow(LockedError)
    expect(() => moveStop(locked, t.stops[0].id, 2)).toThrow(LockedError)
    expect(() => run(locked, 'moveActivity', { itemId: i.id, day: 1, start: 600 })).toThrow(LockedError)
    expect(() => run(locked, 'removeActivity', { itemId: i.id })).toThrow(LockedError)
    expect(() => run(locked, 'requoteFlights')).toThrow(LockedError)
  })
  test('the agent cannot unlock or touch confirmed bookings', () => {
    const t = plan(), i = t.items[0], x = { ...t, items: t.items.map((y) => (y.id === i.id ? { ...y, status: 'confirmed' as const } : y)) }
    expect(() => run(x, 'removeActivity', { itemId: i.id }, 'agent')).toThrow(LockedError)
    expect(() => run(x, 'lockActivity', { itemId: i.id, locked: false }, 'agent')).toThrow(LockedError)
  })
})

describe('commands', () => {
  test('unknown names and malformed arguments are rejected', () => {
    const t = plan()
    for (const [n, a] of [['bookFlight', {}], ['constructor', {}], ['setNights', { stopId: 'x', nights: -4 }], ['setNights', { stopId: t.stops[0].id, nights: 3, extra: 1 }], ['focusMap', 'nowhere']] as const) expect(() => execute(n, a, ctx(t))).toThrow(PlanError)
  })
  test('adding, reordering and removing cities keeps dates and legs whole', () => {
    let t = plan()
    t = run(t, 'addDestination', { cityId: 'hiroshima' })
    expect(t.legs.length).toBe(t.stops.length - 1)
    expect(errors(t).filter((e) => e.id.startsWith('return'))).toEqual([])
    t = run(t, 'moveDestination', { stopId: t.stops[3].id, position: 1 })
    expect(t.stops[1].cityId).toBe('hiroshima')
    t = run(t, 'removeDestination', { stopId: t.stops[1].id })
    expect(t.stops.map((s) => s.cityId)).toEqual(['tokyo', 'kyoto', 'osaka'])
  })
  test('one step fixes what a shorter stay broke, and keeps every activity', () => {
    const t = plan(), short = run(t, 'setNights', { stopId: t.stops[0].id, nights: t.stops[0].nights - 1 }), bad = (x: typeof t) => conflicts(x).filter((c) => c.severity !== 'info').length
    const fixed = fixAll({ trip: short, saved: [], rates, now: NOW, actor: 'user' }, t.stops[0].id)
    expect(fixed.stops[0].nights).toBe(short.stops[0].nights)
    expect(bad(short)).toBeGreaterThan(0); expect(bad(fixed)).toBeLessThan(bad(short)); expect(fixed.items.length).toBe(short.items.length)
    expect(conflicts(fixed).some((c) => c.id === 'return-date')).toBe(false)
  })
  test('plain words edit the open trip, in both languages', () => {
    const t = plan(), of = (s: string) => interpretEdit(s, ctx(t))?.edits.map((e) => e.command)
    expect(of('add Hiroshima')).toEqual(['addDestination']); expect(of('quita Osaka')).toEqual(['removeDestination']); expect(of('budget $4,000')).toEqual(['updateTripConstraints']); expect(of('make it cheaper')).toEqual(['optimizeItinerary']); expect(of('3 people')).toEqual(['updateTripConstraints'])
    expect(interpretEdit('3 noches en Tokio', ctx(t))).toEqual({ edits: [{ command: 'setNights', args: { stopId: t.stops[0].id, nights: 3 } }], unread: [] })
    expect(of('¿qué puedo hacer en Tokio si llueve?')).toBeUndefined()
    const more = run(t, 'updateTripConstraints', interpretEdit('3 people', ctx(t))!.edits[0].args)
    expect(more.travelers.length).toBe(3)
    expect(diffTrips(t, more, rates).map((m) => m[0])).toContain('Travellers: from {a} to {b}')
  })
  test('an edit replaces, dates and sizes a city, and says what it could not use', () => {
    const t = plan(), [tokyo, , osaka] = t.stops, of = (s: string) => interpretEdit(s, ctx(t))
    expect(of('add Naples and Nara')).toEqual({ edits: [{ command: 'addDestination', args: { cityId: 'naples' } }], unread: ['Nara'] })
    expect(of('add Nara')).toBeNull()
    expect(of('Hiroshima instead of Osaka')?.edits).toEqual([{ command: 'removeDestination', args: { stopId: osaka.id } }, { command: 'addDestination', args: { cityId: 'hiroshima' } }])
    expect(of('cambia Osaka por Hiroshima')?.edits.map((e) => e.command)).toEqual(['removeDestination', 'addDestination'])
    expect(of('agrega Nápoles 3 noches')?.edits).toEqual([{ command: 'addDestination', args: { cityId: 'naples', nights: 3 } }])
    expect(of('5 nights in Tokyo, remove Osaka')?.edits).toEqual([{ command: 'removeDestination', args: { stopId: osaka.id } }, { command: 'setNights', args: { stopId: tokyo.id, nights: 5 } }])
    expect(of('del 3 al 12 de febrero')?.edits).toEqual([{ command: 'updateTripConstraints', args: { days: 10, start: '2027-02-03' } }])
  })
})

describe('budget', () => {
  test('every total is the exact sum of its lines', () => {
    for (const cur of ['USD', 'EUR', 'JPY', 'COP']) {
      const t = { ...plan(), budget: { amount: 1_000_000, currency: cur } }, b = budget(t, rates), add = (l: [string, { amount: number }][]) => l.reduce((s, [, m]) => s + m.amount, 0)
      expect(b.lines.every((l) => l.money.currency === cur && Number.isInteger(l.money.amount))).toBe(true)
      expect(b.lines.reduce((s, l) => s + l.money.amount, 0)).toBe(b.subtotal.amount)
      expect(add(b.byCategory)).toBe(b.subtotal.amount)
      expect(b.subtotal.amount + b.contingency.amount).toBe(b.total.amount)
      expect(b.remaining.amount).toBe(1_000_000 - b.total.amount)
    }
  })
  test('two travellers share a room but not a seat', () => {
    const one = plan(), two = run(one, 'updateTripConstraints', { travelers: 2 }), line = (t: Trip, c: string) => budget(t, rates).lines.filter((l) => l.category === c).reduce((s, l) => s + l.money.amount, 0)
    expect(line(two, 'accommodation')).toBeCloseTo(line(one, 'accommodation'), -4)
    expect(line(two, 'flights')).toBe(line(one, 'flights') * 2)
  })
  test('own expenses multiply by person and night, and paid ones are confirmed', () => {
    const t = bare(), nights = t.stops.reduce((s, x) => s + x.nights, 0)
    const x = run(t, 'updateTripConstraints', { travelers: 2 })
    const b = budget({ ...x, expenses: [{ id: 'e', label: 'Wifi', category: 'connectivity', amount: { amount: 500, currency: 'USD' }, scope: 'person', every: 'night', paid: true }] }, rates)
    expect(b.lines.at(-1)).toMatchObject({ money: { amount: 500 * 2 * nights }, state: 'confirmed', paid: true })
    expect(b.paid.amount).toBe(500 * 2 * nights)
  })
  test('unknown costs are listed, not counted as zero', () => {
    const t = bare(), b = budget({ ...t, stops: t.stops.map((s, i) => (i ? s : { ...s, stay: null })) }, rates)
    expect(b.unknowns.map((m) => m[0])).toContain('Accommodation in {city} is not chosen, so it is missing from the total')
  })
  test('activities with no known price are named in one line, and known or free ones are not', () => {
    const t = bare(), [s] = t.stops, item = (title: string, x: object) => activity(s.id, 1, 600, { title, cost: null, ...x })
    const b = budget({ ...t, items: [item('Tour', { costBasis: 'unknown' }), item('Show', { costBasis: 'unknown' }), item('Park', { costBasis: 'free' }), item('Lunch', { costBasis: 'food' }), item('Museum', { costBasis: 'user', cost: { amount: 1500, currency: 'USD' } })] }, rates)
    expect(b.unknowns.filter((m) => /no known price/.test(m[0]))).toEqual([['{n} activities have no known price: {list}', { n: 2, list: 'Tour, Show' }]])
  })
  test('a road trip prices fuel, rental and parking, and says tolls are unknown', () => {
    const b = budget(plan(EXAMPLES[3].prompt), rates)
    expect(b.byCategory.map(([k]) => k)).toEqual(expect.arrayContaining(['fuel', 'rental car', 'parking']))
    expect(b.unknowns.map((m) => m[0])).toContain('Toll and vignette costs are unknown: no toll price source is connected')
  })
})

describe('import and export', () => {
  test('JSON round trip keeps the plan and never reuses the id', () => {
    const t = plan(), back = fromJson(toJson(t))
    expect(back.id).not.toBe(t.id)
    expect({ ...back, id: 0, groupId: 0 }).toEqual({ ...JSON.parse(JSON.stringify(t)), id: 0, groupId: 0 })
    expect(budget(back, rates).total).toEqual(budget(t, rates).total)
  })
  test('trips saved with invented airlines and hotels keep their amounts and lose the names', () => {
    const t = plan(), f = t.flight!, old = { ...t, flight: { ...f, bags: 0, slices: f.slices.map((s) => ({ ...s, segments: s.segments.map((g) => ({ ...g, carrier: 'Meridian Demo Air' })) })), source: { ...f.source, dataType: 'demo' } }, stops: t.stops.map((s) => ({ ...s, stay: { ...s.stay!, id: `demo-${s.cityId}-2`, name: 'Compass Rooms', near: 'Nowhere Lane', source: { ...s.stay!.source, dataType: 'demo' } } })) }
    const back = Trip.parse(migrate(old)); expect(JSON.stringify(back)).not.toMatch(/Demo Air|Compass|Nowhere|"demo"/); expect(back.flight!.price).toEqual(f.price); expect(back.stops.map((s) => s.stay!.nightly)).toEqual(t.stops.map((s) => s.stay!.nightly))
    expect(migrate({ stops: [null], flight: 3 })).toBeTruthy()
  })
  test('broken, foreign and newer files are refused with a reason', () => {
    expect(() => fromJson('nope')).toThrow(/JSON/); expect(() => fromJson('{"trip":{"schema":1}}')).toThrow(/valid ATLAS/); expect(() => fromJson(JSON.stringify({ trip: { ...plan(), schema: 99 } }))).toThrow(/newer/)
    const t = plan(); expect(() => fromJson(JSON.stringify({ ...t, stops: [{ ...t.stops[0], cityId: 'atlantis' }] }))).toThrow()
  })
  test('a hostile link cannot enter through an import', () => {
    const t = plan(); expect(() => fromJson(JSON.stringify({ ...t, flight: { ...t.flight, bookingUrl: 'javascript:alert(1)' } }))).toThrow(/valid ATLAS/)
  })
  test('CSV defuses formulas and matches the budget', () => {
    const t = { ...bare(), expenses: [{ id: 'e', label: '=HYPERLINK("http://x")', category: 'other' as const, amount: { amount: 100, currency: 'USD' }, scope: 'shared' as const, every: 'once' as const, paid: false }] }
    const csv = toCsv(t, rates, (m) => m[0])
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`); expect(csv).not.toContain('"=')
  })
  test('the calendar uses UTC instants, escapes text and folds long lines', () => {
    const t = bare(), x = { ...t, items: [activity(t.stops[0].id, 1, 600, { title: 'Sushi, sake; and a very long name '.repeat(4), notes: 'line\nbreak' })] }, ics = toIcs(x)
    const s = stopSchedule(x)[0], start = zoned(s.arrive)
    expect(ics).toContain(`DTSTART:${start}T010000Z`) // 10:00 in Tokyo
    expect(ics).toContain('Sushi\\, sake\\;'); expect(ics).toContain('line\\nbreak')
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    expect(ics).toContain('(estimated time\\, not booked)')
  })
  test('GeoJSON labels flights as schematic', () => {
    const g = toGeoJson(plan()); expect(g.features.filter((f) => f.properties!.kind === 'flight').every((f) => f.properties!.schematic)).toBe(true); expect(g.features.length).toBeGreaterThan(30)
  })
})
const zoned = (arrive: string) => new Date(Date.parse(arrive) + 864e5).toISOString().slice(0, 10).replaceAll('-', '')

test('withStops keeps the leg between neighbours that stay neighbours', () => {
  const t = plan(), x = withStops(t, [...t.stops, { ...t.stops[0], id: 'extra', cityId: 'hiroshima' }])
  expect(x.legs.slice(0, 2)).toEqual(t.legs)
})

test('the catalogue gives almost every city a photo', () => { expect(cities.filter((c) => cityPhoto(c.id)).length).toBeGreaterThan(120) })
