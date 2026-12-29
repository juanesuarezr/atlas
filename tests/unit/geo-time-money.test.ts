import { describe, expect, test } from 'vitest'
import { bounds, distanceKm, greatCircle, inside, subsolar, sun } from '../../src/domain/geo.ts'
import { convert, format, major, split, sum, usd } from '../../src/domain/money.ts'
import { addDays, diffDays, isOpen, local, offsetMinutes, openOn, weekday, zonedToUtc } from '../../src/domain/time.ts'
import { airports, cities, gateway, groundLeg } from '../../src/domain/world.ts'
import { rates } from './fixtures.ts'

const BOG = airports.BOG, HND = airports.HND, SYD = airports.SYD, LAX = airports.LAX

describe('geography', () => {
  test('great-circle distances match published values', () => {
    expect(distanceKm({ lat: 51.4775, lon: -0.4614 }, { lat: 40.6398, lon: -73.7789 })).toBeCloseTo(5540, -1.5) // LHR to JFK
    expect(distanceKm(BOG, HND)).toBeGreaterThan(14200); expect(distanceKm(BOG, HND)).toBeLessThan(14400)
    expect(distanceKm(BOG, BOG)).toBe(0)
  })
  test('the arc bends towards the pole and keeps its total length', () => {
    const path = greatCircle(LAX, airports.FRA ?? airports.CDG)
    expect(Math.max(...path.map((p) => p[1]))).toBeGreaterThan(55)
    const total = path.slice(1).reduce((s, p, i) => s + distanceKm({ lon: path[i][0], lat: path[i][1] }, { lon: p[0], lat: p[1] }), 0)
    expect(total).toBeCloseTo(distanceKm(LAX, airports.FRA ?? airports.CDG), 0)
  })
  test('routes over the antimeridian never jump across the map', () => {
    for (const [a, b] of [[SYD, LAX], [HND, LAX], [BOG, HND]] as const) {
      const path = greatCircle(a, b)
      expect(Math.max(...path.slice(1).map((p, i) => Math.abs(p[0] - path[i][0])))).toBeLessThan(30)
    }
    const [w, , e] = bounds([[HND.lon, HND.lat], [LAX.lon, LAX.lat]])
    expect(e - w).toBeLessThan(180)
    expect(e).toBeGreaterThan(180)
  })
  test('sun position and daylight are right at solstice and equinox', () => {
    expect(subsolar(new Date('2026-06-21T12:00:00Z')).lat).toBeCloseTo(23.4, 0)
    expect(Math.abs(subsolar(new Date('2026-03-20T15:00:00Z')).lat)).toBeLessThan(0.5)
    expect(sun('2026-06-21', { lat: 80, lon: 0 }).daylight).toBe(1440)
    expect(sun('2026-12-21', { lat: 80, lon: 0 }).daylight).toBe(0)
    expect(sun('2026-03-20', { lat: 0, lon: 0 }).daylight).toBeGreaterThan(720)
  })
  test('the dataset is geographically consistent', () => {
    for (const c of cities) {
      expect(Math.abs(c.lat), c.id).toBeLessThan(90)
      expect(() => new Intl.DateTimeFormat('en', { timeZone: c.tz })).not.toThrow()
      expect(airports[gateway(c).code], c.id).toBeDefined()
      for (const a of c.airports) expect(distanceKm(c, airports[a]), `${c.id} ${a}`).toBeLessThan(130)
    }
    const there = groundLeg('rail', 'tokyo', 'kyoto'), back = groundLeg('rail', 'kyoto', 'tokyo')
    expect(back?.minutes).toBe(there?.minutes)
    expect(back?.path?.[0]).toEqual(there?.path?.at(-1))
  })
})

describe('time zones', () => {
  test('wall clock to UTC in both hemispheres and across daylight saving', () => {
    expect(zonedToUtc('2027-03-12', 600, 'America/Bogota').toISOString()).toBe('2027-03-12T15:00:00.000Z')
    expect(zonedToUtc('2027-03-12', 600, 'Asia/Tokyo').toISOString()).toBe('2027-03-12T01:00:00.000Z')
    expect(zonedToUtc('2027-07-01', 600, 'Europe/Madrid').toISOString()).toBe('2027-07-01T08:00:00.000Z')
    expect(zonedToUtc('2027-01-01', 600, 'Europe/Madrid').toISOString()).toBe('2027-01-01T09:00:00.000Z')
    expect(offsetMinutes(Date.parse('2027-01-01'), 'Australia/Sydney')).toBe(660)
  })
  test('the hour skipped by daylight saving moves forward, the repeated one takes the first pass', () => {
    // Madrid springs forward on 28 March 2027 at 02:00 and falls back on 31 October at 03:00
    expect(local(zonedToUtc('2027-03-28', 150, 'Europe/Madrid'), 'Europe/Madrid')).toEqual({ date: '2027-03-28', minutes: 210 })
    expect(zonedToUtc('2027-10-31', 150, 'Europe/Madrid').toISOString()).toBe('2027-10-31T00:30:00.000Z')
  })
  test('an instant lands on the right local date over the date line', () => {
    expect(local('2027-03-13T18:00:00Z', 'Asia/Tokyo')).toEqual({ date: '2027-03-14', minutes: 180 })
    expect(local('2027-03-13T02:00:00Z', 'America/Bogota')).toEqual({ date: '2027-03-12', minutes: 1260 })
  })
  test('date arithmetic survives leap years', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29'); expect(addDays('2027-02-28', 1)).toBe('2027-03-01'); expect(diffDays('2027-12-31', '2028-03-01')).toBe(61); expect(weekday('2027-03-15')).toBe(0)
  })
  test('opening hours are read only when certain', () => {
    expect(openOn('Mo-Fr 09:00-17:00; Sa 10:00-14:00', 5)).toEqual([[600, 840]])
    expect(openOn('Mo-Fr 09:00-17:00', 6)).toEqual([])
    expect(openOn('Tu-Su 11:30-14:00,17:30-22:00; Mo off', 1)).toEqual([[690, 840], [1050, 1320]])
    expect(openOn('Mo-Sa 09:00-12:00, Su 10:00-11:00', 6)).toEqual([[600, 660]])
    expect(openOn('Fr-Mo 18:00-02:00', 0)).toEqual([[1080, 1560]])
    expect(openOn('24/7', 3)).toEqual([[0, 1440]])
    for (const unsure of ['sunrise-sunset', 'Apr-Oct 09:00-18:00', 'by appointment', undefined]) expect(openOn(unsure, 2)).toBeNull()
    expect(isOpen([[540, 1020]], 1000, 60)).toBe(false); expect(isOpen([[540, 1020]], 960, 60)).toBe(true); expect(isOpen(null, 0, 60)).toBeNull()
  })
})

describe('money', () => {
  test('converts between currencies with different minor units', () => {
    expect(convert(usd(100), 'EUR', rates)).toEqual({ amount: 9000, currency: 'EUR' })
    expect(convert(usd(100), 'JPY', rates)).toEqual({ amount: 15000, currency: 'JPY' }) // no decimals
    expect(convert({ amount: 15000, currency: 'JPY' }, 'USD', rates)).toEqual({ amount: 10000, currency: 'USD' })
    expect(convert(usd(100), 'KWD', rates)).toEqual({ amount: 30000, currency: 'KWD' }) // three decimals
    expect(convert({ amount: 9000, currency: 'EUR' }, 'JPY', rates).amount).toBe(15000)
  })
  test('a missing rate is an error, never one to one', () => expect(() => convert(usd(1), 'XXX', rates)).toThrow(/exchange rate/))
  test('mixed currencies cannot be added', () => expect(() => sum([usd(1), { amount: 1, currency: 'EUR' }], 'USD')).toThrow(/Mixed/))
  test('splitting never loses or invents a cent', () => {
    for (const [amount, n] of [[1000, 3], [1, 4], [99999, 7], [-1000, 3]]) expect(split({ amount, currency: 'USD' }, n).reduce((s, m) => s + m.amount, 0)).toBe(amount)
  })
  test('typed units become minor units, and formatting follows the currency', () => {
    expect(major(19.99, 'USD').amount).toBe(1999); expect(major(1500, 'JPY').amount).toBe(1500)
    expect(format({ amount: 350000, currency: 'USD' })).toBe('$3,500'); expect(format({ amount: 1999, currency: 'USD' }, 'en', true)).toBe('$19.99')
  })
})

test('a point is inside an area, but not in its hole or beside it', () => {
  const g: GeoJSON.Geometry = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] }
  expect([[1, 1], [5, 5], [11, 5], [-1, 5], [9, 9.5]].map((p) => inside(p as [number, number], g))).toEqual([true, false, false, false, true])
  expect(inside([1, 1], { type: 'MultiPolygon', coordinates: [g.coordinates] })).toBe(true); expect(inside([1, 1], { type: 'Point', coordinates: [1, 1] })).toBe(false)
})
