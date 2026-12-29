import { afterEach, describe, expect, test, vi } from 'vitest'
import { execute, interpretEdit } from '../../src/domain/commands.ts'
import { fromJson, toJson } from '../../src/domain/export.ts'
import { createTrip, likelyPlace, parseRequest } from '../../src/domain/planner.ts'
import { fromLink, toLink } from '../../src/domain/share.ts'
import { conflicts, legOptions } from '../../src/domain/trip.ts'
import { adopt, airports, airportTz, city, findCity, gateway, spotId } from '../../src/domain/world.ts'
import { createApp } from '../../src/server/app.ts'
import { clearCache } from '../../src/server/net.ts'
import { NOW, plan, rates } from './fixtures.ts'

const NARA = { name: 'Nara', cc: 'JP', lat: 34.68505, lon: 135.80486, tz: 'Asia/Tokyo' }, dry = async () => false, wet = async () => true

describe('a city outside the bundled ones', () => {
  test('joined by road it can be reached by land, and its prices are borrowed out loud', async () => {
    const c = city(await adopt(NARA, dry))
    expect(c).toMatchObject({ name: 'Nara', cc: 'JP', land: city('osaka').land, climate: [] }); expect(city(c.like!).cc).toBe('JP')
    expect(legOptions('osaka', c.id, '2027-03-01').map((l) => l.mode)).toContain('bus')
    expect(gateway(c).km).toBeLessThan(80)
  })
  test('across the sea, or when nobody can say, no road is invented', async () => {
    const menorca = { name: 'Menorca', cc: 'ES', lat: 39.97466, lon: 4.07405, tz: 'Europe/Madrid' }
    expect(legOptions('barcelona', await adopt(menorca, wet), '2027-03-01').map((l) => l.mode)).not.toContain('bus')
    const failing = await adopt({ ...menorca, name: 'Ciutadella' }, async () => { throw new Error('down') })
    expect(legOptions('barcelona', failing, '2027-03-01').map((l) => l.mode)).not.toContain('drive')
  })
  test('a place on top of a bundled city is that city', async () => expect(await adopt({ ...NARA, name: 'Osaka centro', lat: city('osaka').lat, lon: city('osaka').lon }, dry)).toBe('osaka'))
  test('it survives a file and a link without any registry, and a broken one is refused', async () => {
    const id = await adopt(NARA, dry), t = execute('addDestination', { cityId: id, nights: 2 }, { trip: plan(), saved: [], rates, actor: 'user' }).trip!
    expect(fromJson(toJson(t)).stops.at(-1)!.cityId).toBe(id); expect((await fromLink(await toLink(t))).stops.map((s) => s.cityId)).toContain(id)
    expect(() => fromJson(toJson(t).replaceAll('Asia/Tokyo', 'Mars/Base'))).toThrow()
    for (const bad of ['geo|X|JP|95|1|Asia/Tokyo|jp', 'geo|X|JP|1||Asia/Tokyo|jp', 'geo|X|Japan|1|1|Asia/Tokyo|jp', 'geo||JP|1|1|Asia/Tokyo|jp', 'geo|X|JP|1|1|Asia/Tokyo|jp|more', 'geo|X|JP|1|1|Asia/Tokyo|<b>', 'nowhere']) expect(findCity(bad), bad).toBeUndefined()
  })
  test('once found, the reader knows it by name, short or long', async () => {
    const id = await adopt(NARA, dry), cebu = await adopt({ name: 'Ciudad de Cebú', cc: 'PH', lat: 10.31672, lon: 123.89071, tz: 'Asia/Manila' }, wet)
    expect(parseRequest('From Bogota to Tokyo, Osaka and Nara for 12 days', NOW)).toMatchObject({ cityIds: ['tokyo', 'osaka', id], unread: [] })
    expect(parseRequest('Quiero ir a Cebu 8 dias', NOW).cityIds).toEqual([cebu])
    expect(interpretEdit('add Nara', { trip: plan(), saved: [], rates, actor: 'user' })!.edits[0]).toMatchObject({ command: 'addDestination', args: { cityId: id } })
    const t = createTrip(parseRequest('From Bogota to Tokyo, Osaka and Nara for 12 days with $4000', NOW), rates)
    expect(t.stops.length).toBe(3); expect(conflicts(t).filter((c) => c.severity === 'error')).toEqual([])
  })
  test('names with the separator inside cannot break the id', () => expect(findCity(spotId({ ...NARA, name: 'A|B|C', land: 'jp' }))!.name).toBe('A B C'))
})

test('every airport knows its clock', () => { for (const code of Object.keys(airports)) expect(() => new Intl.DateTimeFormat('en', { timeZone: airportTz(code)! }), code).not.toThrow() })

describe('which place a word means', () => {
  const p = (name: string, cc: string, people: number, kind: 'city' | 'island' | 'country' = 'city') => ({ name, cc, people, kind })
  const cordoba = [p('Córdoba', 'AR', 2106734), p('Córdoba', 'ES', 325708)]
  test('the largest, unless the text names another country', () => { expect(likelyPlace('Cordoba', cordoba, 'Cordoba 5 dias')!.cc).toBe('AR'); expect(likelyPlace('Cordoba', cordoba, 'Cordoba en España 5 dias')!.cc).toBe('ES') })
  test('a whole country is said, not guessed', () => expect(likelyPlace('Filipinas', [p('Filipinas', 'PH', 116e6, 'country'), p('Filipinas', 'PA', 147)], 'viaje a Filipinas')!.kind).toBe('country'))
  test('any lower case word is not a village', () => { expect(likelyPlace('linda', [p('Linda', 'US', 17000)], 'una playa linda')).toBeNull(); expect(likelyPlace('nara', [p('Nara', 'JP', 367353)], 'agrega nara')!.cc).toBe('JP') })
  test('another name is never good enough', () => expect(likelyPlace('Relaxo', [p('Relaxation', 'US', 9000)], 'Relaxo')).toBeNull())
})

describe('the search service', () => {
  afterEach(() => { vi.unstubAllGlobals(); clearCache() })
  const answers = (f: (url: string) => unknown) => vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(f(String(url))), { headers: { 'content-type': 'application/json' } }))
  const get = async (path: string) => { const r = await createApp().request(`http://localhost${path}`, { headers: { host: 'localhost' } }); return { status: r.status, body: await r.json() } }
  test('keeps cities, islands and countries and drops the rest', async () => {
    const base = { latitude: 34.7, longitude: 135.8, country_code: 'JP', timezone: 'Asia/Tokyo' }
    answers(() => ({ results: [{ ...base, name: 'Nara', feature_code: 'PPLA', population: 367353 }, { ...base, name: 'Nara Airport', feature_code: 'AIRP' }, { name: 'Broken', feature_code: 'PPL' }, { ...base, name: 'Japan', feature_code: 'PCLI' }] }))
    expect((await get('/api/places?q=nara&language=en')).body.places.map((p: { name: string; kind: string }) => [p.name, p.kind])).toEqual([['Nara', 'city'], ['Japan', 'country']])
    expect((await get('/api/places?q=n&language=en')).status).toBe(400)
  })
  test('reads the nearest article as a guide, or says there is none', async () => {
    const id = encodeURIComponent(spotId({ ...NARA, land: 'jp' }))
    answers((u) => (u.includes('geosearch') ? { query: { geosearch: [{ title: 'Nara', dist: 400 }] } } : { query: { pages: { 1: { title: 'Nara', revisions: [{ timestamp: '2026-01-02T00:00:00Z', slots: { main: { '*': "{{see|name=Todai-ji|lat=34.68|long=135.84|price=&yen;600|content=Home to a very large and famous bronze Buddha.}}" } } }] } } } }))
    expect((await get(`/api/guide?city=${id}`)).body).toMatchObject({ title: 'Nara', revised: '2026-01-02', items: [{ type: 'do', name: 'Todai-ji', price: '¥600', page: 'Nara' }] })
    clearCache(); answers(() => ({ query: { geosearch: [] } }))
    expect(await get(`/api/guide?city=${id}`)).toEqual({ status: 200, body: null })
    expect((await get('/api/guide?city=nowhere')).status).toBe(400)
  })
})
