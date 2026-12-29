import { beforeEach, describe, expect, test, vi } from 'vitest'
import { listings } from '../../src/server/wikitext.ts'
import { COUNTRIES } from '../../data/countries.ts'
import { execute } from '../../src/domain/commands.ts'
import { currencyOf, major, rounded } from '../../src/domain/money.ts'
import { createTrip, estimateRoute, orderRoute, parseRequest, ROUTES } from '../../src/domain/planner.ts'
import { adviseLegs, dayItems, drierDay, flightSearchFor, legOptions, swapDays } from '../../src/domain/trip.ts'
import { Trip, type Trip as TripT } from '../../src/domain/types.ts'
import { airportsNear, cities, city } from '../../src/domain/world.ts'
import { along } from '../../src/server/along.ts'
import { events, geohash } from '../../src/server/events.ts'
import { clearCache } from '../../src/server/net.ts'
import { decode, departures, normalizeRides } from '../../src/server/transit.ts'
import { tours } from '../../src/server/viator.ts'
import { bare, NOW, plan, rates } from './fixtures.ts'

const answer = (...bodies: unknown[]) => { let i = 0; return vi.fn(async () => new Response(JSON.stringify(bodies[Math.min(i++, bodies.length - 1)]))) as unknown as typeof fetch }
const run = (trip: TripT, name: string, args: object) => execute(name, args, { trip, saved: [], rates, actor: 'user' }).trip!
beforeEach(() => { clearCache(); vi.stubEnv('NODE_ENV', 'test') })

describe('currency by country', () => {
  test('each country has its own, the euro area shares one, dollarised ones show dollars', () => { expect(['CO', 'ES', 'JP', 'EC', undefined].map(currencyOf)).toEqual(['COP', 'EUR', 'JPY', 'USD', 'USD']) })
  test('suggested amounts are round and never fall under the smallest coin', () => { expect(rounded(major(6_800_840, 'COP'))).toEqual(major(6_800_000, 'COP')); expect(rounded({ amount: 123456, currency: 'USD' }, 3).amount).toBe(123000); expect(rounded({ amount: 7, currency: 'JPY' }).amount).toBe(7) })
  test('a bare $ means pesos only when the amount makes sense in pesos', () => {
    expect(parseRequest('Japan for 15 days with $14,000,000', NOW, 'bogota', 'COP').budget).toEqual(major(14_000_000, 'COP'))
    for (const x of ['12 millones de pesos', '$12 millones de pesos', '12 millones', '$12.000.000', '12 millones de pesos colombianos']) expect(parseRequest(`Italia 12 días con ${x}`, NOW, 'bogota', 'COP').budget, x).toEqual(major(12_000_000, 'COP'))
    expect(parseRequest('Italia 12 días con 3 mil dólares para abril', NOW, 'bogota', 'COP')).toMatchObject({ budget: major(3000, 'USD'), start: '2027-04-10' })
    expect(parseRequest('Japan for 15 days with $3,500', NOW, 'bogota', 'COP').budget?.currency).toBe('USD')
  })
  test('every city has practical facts for its country', () => { expect([...new Set(cities.map((c) => c.cc))].filter((cc) => !COUNTRIES[cc])).toEqual([]) })
})

describe('routes between countries', () => {
  test('one clear recommendation, and every option says why', () => {
    const list = adviseLegs(legOptions('madrid', 'barcelona', '2027-03-10'), 2)
    expect(list[0]).toMatchObject({ leg: { mode: 'train' } }); expect(list[0].badges).toContain('Recommended')
    expect(list.filter((a) => a.badges.includes('Recommended')).length).toBe(1); expect(list.every((a) => a.why[0].length > 5)).toBe(true)
  })
  test('the shortest order starts near home and keeps every city', () => {
    const mixed = ['berlin', 'madrid', 'amsterdam', 'barcelona', 'paris'], out = orderRoute(mixed, 'bogota')
    expect([...out].sort()).toEqual([...mixed].sort()); expect(['madrid', 'berlin', 'amsterdam']).toContain(out[0]); expect(Math.abs(out.indexOf('madrid') - out.indexOf('barcelona'))).toBe(1)
  })
  test('ready routes become valid trips with a way to travel every stretch', () => {
    expect(ROUTES.length).toBeGreaterThan(1)
    for (const r of ROUTES) {
      const q = { ...parseRequest('trip', NOW), originId: 'bogota', cityIds: r.cityIds, days: r.days, interests: r.interests }
      if (r.cityIds.includes('bogota')) continue
      expect(estimateRoute(r.cityIds, r.days, q)!.modes.length).toBe(r.cityIds.length - 1)
      const t = createTrip(q, rates); expect(Trip.safeParse(t).success, r.id).toBe(true); expect(t.legs.length).toBe(r.cityIds.length - 1)
    }
  }, 30_000)
})

describe('picks from the marketplace', () => {
  const pick = { cityId: 'kyoto', title: 'Tea ceremony with a host', url: 'https://example.com/tea', minutes: 120, category: 'custom', cost: { amount: 4500, currency: 'USD' } }
  test('are placed when the trip is built', () => { const t = createTrip({ ...parseRequest('Tokyo and Kyoto for 10 days from Bogotá', NOW), picks: [pick] }, rates), i = t.items.find((x) => x.title === pick.title)!; expect(i).toMatchObject({ url: pick.url, costBasis: 'quote', cost: pick.cost }); expect(t.stops.find((s) => s.id === i.stopId)!.cityId).toBe('kyoto') })
  test('go to a free slot of an open trip, and only to a city it visits', () => { const t = run(bare(), 'addChoice', pick); expect(t.items.length).toBe(1); expect(() => run(bare(), 'addChoice', { ...pick, cityId: 'paris' })).toThrow(/not part of this trip/) })
  test('refuse links that are not web pages', () => { expect(() => run(bare(), 'addChoice', { ...pick, url: 'javascript:alert(1)' })).toThrow(/Invalid arguments/) })
})

describe('flights and days', () => {
  test('a one-way trip asks for one flight', () => { expect(flightSearchFor(run(bare(), 'updateTripConstraints', { returnHome: false }))!.slices.length).toBe(1) })
  test('another airport of the same city can be chosen, a far one cannot', () => {
    const near = airportsNear(city('tokyo')).map((a) => a.code); expect(near.length).toBeGreaterThan(1)
    const other = near.find((c) => c !== flightSearchFor(bare())!.slices[0].to)!
    expect(flightSearchFor(run(bare(), 'updateTripConstraints', { airport: { cityId: 'tokyo', code: other } }))!.slices[0].to).toBe(other)
    expect(() => run(bare(), 'updateTripConstraints', { airport: { cityId: 'tokyo', code: 'MAD' } })).toThrow(/does not serve/)
  })
  test('outdoor plans move to a drier day only when that breaks nothing', () => {
    const t = plan(), s = t.stops[0], out = { ...t.items.find((i) => i.stopId === s.id)!, id: 'walk', category: 'park', placeId: undefined, day: 1, start: 600, minutes: 60 }, trip = { ...t, items: [out] }
    expect(drierDay(trip, s.id, 1, [null, 80, 10])).toBe(2)
    expect(drierDay(trip, s.id, 1, [null, 30, 0])).toBeNull()
    expect(drierDay({ ...trip, items: [{ ...out, locked: true }] }, s.id, 1, [null, 80, 10])).toBeNull()
    expect(dayItems(swapDays(trip, s.id, 1, 2), s.id, 2).map((i) => i.id)).toEqual(['walk'])
  })
})

describe('Wikivoyage listings', () => {
  const text = `* {{do|name=[[Gondola]] tours | url=https://example.com | lat=45.43 | long=12.33 | price={{EUR|80}} | lastedit=2024-05-01 | content=Guided '''tours''' of the canals \u2014 daily.}}
* {{listing|type=sleep|name=Old Inn|url=javascript:x|content=Rooms {{km|2}} away}} {{see|name=Rocky Cay|content=Beach near a little island}} {{eat|name=Gone|content=Permanently closed since 2020}}`
  test('are read with nested templates, cleaned, and marked as tours', () => {
    const l = listings(text); expect(l.map((x) => x.name)).toEqual(['Gondola tours', 'Old Inn', 'Rocky Cay'])
    expect(l[0]).toMatchObject({ type: 'do', tour: true, edited: '2024-05', lat: 45.43, text: 'Guided tours of the canals, daily.' }); expect(l[1].url).toBeUndefined()
  })
})

describe('timetables', () => {
  const place = (name: string) => ({ name, lat: 40, lon: -3 }), leg = (mode: string, minutes: number, more = {}) => ({ mode, duration: minutes * 60, from: place('A'), to: place('B'), startTime: '2027-01-12T07:00:00Z', endTime: '2027-01-12T10:00:00Z', ...more })
  const trip = (...legs: object[]) => ({ duration: 10800, startTime: '2027-01-12T07:00:00Z', endTime: '2027-01-12T10:00:00Z', transfers: 1, legs })
  const raw = { itineraries: [trip(leg('WALK', 5), leg('HIGHSPEED_RAIL', 150, { displayName: 'AVE 03083', agencyName: 'Renfe', agencyUrl: 'javascript:x' }), leg('SUBWAY', 5)), trip(leg('AIRPLANE', 60)), trip(leg('WALK', 60))] }
  test('keep rides on land or water, named, and drop flights, walks and unsafe links', () => { const d = normalizeRides(raw); expect(d.length).toBe(1); expect(d[0]).toMatchObject({ mode: 'train', minutes: 180, transfers: 1 }); expect(d[0].rides[0]).toMatchObject({ name: 'AVE 03083', agency: 'Renfe', url: undefined }) })
  test('polylines decode at any precision', () => expect(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5)).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]))
  test('an unpublished date falls back to the same weekday and says so', async () => {
    const f = answer({ itineraries: [] }, raw), r = await departures({ from: { lat: 1, lon: 1 }, to: { lat: 2, lon: 2 }, at: '2027-03-16T07:00:00.000Z' }, NOW, f)
    expect(r.shifted).toBe('2027-01-05'); expect(new Date(r.shifted!).getUTCDay()).toBe(new Date('2027-03-16').getUTCDay()); expect(r.source.dataType).toBe('cached')
  })
  test('a published date with no service is not replaced', async () => { const r = await departures({ from: { lat: 1, lon: 1 }, to: { lat: 2, lon: 2 }, at: '2026-12-30T07:00:00.000Z' }, NOW, answer({ itineraries: [] })); expect([r.list, r.shifted]).toEqual([[], undefined]) })
})

describe('marketplace providers', () => {
  test('Viator products keep their rating, price and own link; foreign links are refused', async () => {
    const p = { productCode: '1', title: 'Canal tour', productUrl: 'https://www.viator.com/tours/1', reviews: { totalReviews: 812, combinedAverageRating: 4.7 }, pricing: { summary: { fromPrice: 39.5 }, currency: 'EUR' }, flags: ['FREE_CANCELLATION'] }
    const list = await tours({ place: 'Venice', currency: 'EUR', language: 'en' }, 'secret', answer({ products: { results: [p, { ...p, productUrl: 'https://evil.example/viator.com' }, { nothing: 1 }] } }))
    expect(list).toMatchObject([{ rating: 4.7, reviews: 812, price: { amount: 3950, currency: 'EUR' }, freeCancellation: true }]); expect(list.length).toBe(1)
  })
  test('geohash matches a known value', () => expect(geohash(57.64911, 10.40744)).toBe('u4pruy'))
  test('events are read, sorted by date, and broken ones dropped', async () => {
    const e = (id: string, localDate: string) => ({ id, name: id, url: 'https://www.ticketmaster.com/x', dates: { start: { localDate, localTime: '19:30:00' } }, _embedded: { venues: [{ name: 'Arena', location: { latitude: '40.1', longitude: '-3.2' } }] } })
    expect(await events({ lat: 40, lon: -3, from: '2027-01-01', to: '2027-01-05' }, 'k', answer({ _embedded: { events: [e('b', '2027-01-04'), e('a', '2027-01-02'), {}] } }))).toMatchObject([{ id: 'a', time: '19:30', venue: 'Arena', lat: 40.1 }, { id: 'b' }])
  })
  test('sights along a road come in driving order', async () => {
    const list = await along({ path: [[7, 46], [7.5, 46], [8, 46]], charging: true }, answer({ elements: [{ type: 'node', id: 1, lat: 46, lon: 7.9, tags: { tourism: 'viewpoint', name: 'Far' } }, { type: 'way', id: 2, center: { lat: 46, lon: 7.1 }, tags: { amenity: 'charging_station', operator: 'Grid' } }, { type: 'node', id: 3, tags: {} }] }))
    expect(list.map((x) => [x.name, x.kind])).toEqual([['Grid', 'charger'], ['Far', 'viewpoint']])
  })
})
