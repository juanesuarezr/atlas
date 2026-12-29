// Rebuilds data/*.json from open sources. Every raw response is cached in .cache so reruns are cheap and polite.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { CITIES, FERRY, HUBS, RAIL, ROADS } from '../data/seed.ts'

const CACHE = new URL('../.cache/', import.meta.url).pathname
mkdirSync(CACHE, { recursive: true })
const UA = 'atlas-local-dev/0.1'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const failures: string[] = []

async function get(url: string, body?: string, pause = 1000, attempts = 4): Promise<string> {
  const file = CACHE + createHash('sha1').update(url + (body ?? '')).digest('hex')
  if (existsSync(file)) return readFileSync(file, 'utf8')
  if (!attempts) throw new Error('not cached yet')
  for (let attempt = 1; ; attempt++) {
    await sleep(pause * attempt)
    try {
      const r = await fetch(url, { method: body ? 'POST' : 'GET', body, headers: { 'user-agent': UA, accept: 'application/json, text/csv, */*', ...(body && !body.startsWith('{') ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, signal: AbortSignal.timeout(75_000) })
      const text = await r.text()
      if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 120)}`)
      writeFileSync(file, text)
      return text
    } catch (e) {
      console.warn('retry', attempt, url.slice(0, 80), String(e))
      if (attempt >= attempts) throw e
      await sleep(6_000 * attempt)
    }
  }
}
const tryOr = async <T>(label: string, fallback: T, f: () => Promise<T>) => f().catch((e) => { failures.push(`${label}: ${e}`); return fallback })
const round = (n: number, d = 5) => Number(n.toFixed(d))
const today = new Date().toISOString()

function simplify(pts: number[][], tol: number): number[][] {
  if (pts.length < 3) return pts
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1]
  let max = 0, at = 0
  pts.forEach(([x, y], i) => {
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy
    const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy)
    if (d > max) [max, at] = [d, i]
  })
  return max <= tol ? [pts[0], pts[pts.length - 1]] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)]
}

// Ordered: the first matching class names the category.
const CLASSES: [string, string, number][] = [
  ['Q33506', 'museum', 120], ['Q207694', 'museum', 120], ['Q2416723', 'theme park', 300], ['Q43501', 'zoo', 150], ['Q2281788', 'aquarium', 120], ['Q40080', 'beach', 150],
  ['Q839954', 'historic site', 90], ['Q16560', 'palace', 90], ['Q23413', 'castle', 90], ['Q5393308', 'temple', 60], ['Q845945', 'shrine', 60], ['Q44539', 'temple', 60], ['Q32815', 'mosque', 45], ['Q16970', 'church', 45], ['Q34627', 'synagogue', 45],
  ['Q167346', 'garden', 75], ['Q22698', 'park', 75], ['Q330284', 'market', 60], ['Q24354', 'theatre', 60], ['Q153562', 'opera house', 60], ['Q12518', 'viewpoint', 60], ['Q6017969', 'viewpoint', 60], ['Q12280', 'bridge', 30], ['Q174782', 'square', 30],
  ['Q4989906', 'monument', 30], ['Q23397', 'lake', 60], ['Q34038', 'waterfall', 60], ['Q8502', 'mountain', 180], ['Q79007', 'street', 45], ['Q570116', 'landmark', 60],
]
const wide = new Set(['interlaken', 'lucerne', 'como', 'bali', 'phuket', 'siem-reap', 'cancun', 'punta-cana', 'san-jose-cr', 'cusco', 'cape-town', 'cairo', 'santa-marta', 'san-andres', 'pereira', 'tulum', 'antigua', 'mendoza', 'bariloche', 'iguazu', 'reykjavik', 'dubrovnik', 'santorini', 'mallorca', 'nairobi', 'zanzibar', 'luang-prabang', 'da-nang', 'cairns', 'queenstown', 'cartagena'])

/** Dense cities time out on the direct query, so this one narrows by fame before asking for classes. */
const dense = (lat: number, lon: number, radius: number, min: number) => `SELECT ?i ?iLabel ?iDescription ?c ?links ?img ?ks WITH { SELECT ?i (SAMPLE(?c0) AS ?c) (SAMPLE(?l) AS ?links) WHERE {
  SERVICE wikibase:around { ?i wdt:P625 ?c0. bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral; wikibase:radius "${radius}". }
  ?i wikibase:sitelinks ?l. FILTER(?l > ${min}) } GROUP BY ?i ORDER BY DESC(?l) LIMIT 400 } AS %near
WITH { SELECT ?i (GROUP_CONCAT(DISTINCT ?k;separator=",") AS ?ks) WHERE { INCLUDE %near ?i wdt:P31/wdt:P279* ?k. VALUES ?k { ${CLASSES.map((c) => 'wd:' + c[0]).join(' ')} } } GROUP BY ?i } AS %typed
WHERE { INCLUDE %near INCLUDE %typed FILTER NOT EXISTS { ?i wdt:P576 [] } FILTER NOT EXISTS { ?i wdt:P5817 wd:Q56651571 } OPTIONAL { ?i wdt:P18 ?img }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,es,fr,de,it". } } ORDER BY DESC(?links) LIMIT 80`

async function wikidata(lat: number, lon: number, radius: number) {
  const q = `SELECT ?i ?iLabel ?iDescription ?c ?links ?img (GROUP_CONCAT(DISTINCT ?k;separator=",") AS ?ks) WHERE {
  SERVICE wikibase:around { ?i wdt:P625 ?c. bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral; wikibase:radius "${radius}". }
  ?i wikibase:sitelinks ?links. FILTER(?links > 11)
  VALUES ?k { ${CLASSES.map((c) => 'wd:' + c[0]).join(' ')} }
  ?i wdt:P31/wdt:P279* ?k.
  FILTER NOT EXISTS { ?i wdt:P576 [] } FILTER NOT EXISTS { ?i wdt:P5817 wd:Q56651571 }
  OPTIONAL { ?i wdt:P18 ?img }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,es,fr,de,it". }
} GROUP BY ?i ?iLabel ?iDescription ?c ?links ?img ORDER BY DESC(?links) LIMIT 60`
  const ask = (text: string, attempts: number) => get('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(text), undefined, 2000, attempts)
  const json = JSON.parse(await ask(q, 0).catch(() => ask(dense(lat, lon, radius, 14), 2)).catch(() => ask(dense(lat, lon, radius, 30), 4)))
  const seen = new Set<string>(), read = (rows: any[]) => rows.flatMap((b: any) => {
    const qid = b.i.value.split('/').pop()
    if (seen.has(qid) || /^Q\d+$/.test(b.iLabel.value)) return []
    seen.add(qid)
    const ks = b.ks.value.split(',').map((x: string) => x.split('/').pop())
    const cls = CLASSES.find((c) => ks.includes(c[0]))!
    const [x, y] = b.c.value.slice(6, -1).split(' ').map(Number)
    if (/university|school|hospital|station|airport|embassy|stadium|cemetery|company|district|prison|railway/i.test(`${b.iLabel.value} ${b.iDescription?.value ?? ''}`)) return []
    return [{ id: qid, name: b.iLabel.value, description: b.iDescription?.value ?? '', category: cls[1], visitMinutes: cls[2], lat: round(y), lon: round(x), rank: Number(b.links.value), img: b.img?.value as string | undefined }]
  })
  const famous = read(json.results.bindings)
  // Cities with few world-famous places get their locally known ones too
  const more = famous.length < 15 ? read(JSON.parse(await ask(dense(lat, lon, radius, 2), 3).catch(() => '{"results":{"bindings":[]}}')).results.bindings) : []
  return [...famous, ...more].slice(0, 24)
}

const overpass = async (ql: string) => JSON.parse(await get('https://overpass-api.de/api/interpreter', 'data=' + encodeURIComponent(ql), 6000)).elements as any[]
const center = (e: any) => ({ lat: round(e.lat ?? e.center.lat), lon: round(e.lon ?? e.center.lon) })

async function images(places: any[]) {
  const files = [...new Set(places.filter((p) => p.img).map((p) => decodeURIComponent(p.img.split('/').pop()).replace(/_/g, ' ')))] as string[]
  const info = new Map<string, any>()
  for (let i = 0; i < files.length; i += 40) {
    const j = JSON.parse(await get('https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=640&iiextmetadatafilter=LicenseShortName|Artist&titles=' + encodeURIComponent(files.slice(i, i + 40).map((f) => 'File:' + f).join('|')), undefined, 1500))
    for (const p of Object.values<any>(j.query.pages)) if (p.imageinfo) info.set(p.title.slice(5), p.imageinfo[0])
  }
  for (const p of places) {
    if (!p.img) continue
    const m = info.get(decodeURIComponent(p.img.split('/').pop()).replace(/_/g, ' '))
    delete p.img
    const license = m?.extmetadata?.LicenseShortName?.value ?? ''
    if (!m || !/^(CC BY|CC0|Public domain|CC-BY)/i.test(license)) continue
    p.image = { url: m.thumburl.split('?')[0], page: m.descriptionurl, license, artist: (m.extmetadata.Artist?.value ?? 'Unknown').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) }
  }
}

// --- airports
const parseCsv = (line: string) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replaceAll('""', '"'))
const lines = (await get('https://davidmegginson.github.io/ourairports-data/airports.csv')).split('\n')
const head = parseCsv(lines[0])
const wanted = new Set([...HUBS, ...CITIES.flatMap((c) => c[6].split(','))].filter(Boolean))
const airports: Record<string, any> = {}
for (const l of lines.slice(1)) {
  const c = parseCsv(l), code = c[head.indexOf('iata_code')]
  // Large airports with scheduled flights too: live offers connect through them
  if (wanted.has(code) || (/^[A-Z]{3}$/.test(code) && c[head.indexOf('type')] === 'large_airport' && c[head.indexOf('scheduled_service')] === 'yes')) airports[code] = { name: c[head.indexOf('name')], city: c[head.indexOf('municipality')], cc: c[head.indexOf('iso_country')], lat: round(+c[head.indexOf('latitude_deg')]), lon: round(+c[head.indexOf('longitude_deg')]) }
}
for (const w of wanted) if (!airports[w]) failures.push('airport missing: ' + w)
// The clock of every airport: the one of its city when bundled, else the zone Open-Meteo gives for its position
for (const c of CITIES) for (const code of c[6].split(',')) if (airports[code]) airports[code].tz = c[5]
const unzoned = Object.keys(airports).filter((k) => !airports[k].tz)
for (let i = 0; i < unzoned.length; i += 100) await tryOr(`airport zones ${i}`, undefined, async () => {
  const part = unzoned.slice(i, i + 100), rows = JSON.parse(await get(`https://api.open-meteo.com/v1/forecast?latitude=${part.map((k) => airports[k].lat)}&longitude=${part.map((k) => airports[k].lon)}&daily=temperature_2m_max&forecast_days=1&timezone=auto`))
  rows.forEach((r: { timezone: string }, k: number) => { airports[part[k]].tz = r.timezone })
})

// OUT lets a long rebuild finish elsewhere before it replaces the data the app is using
const OUT = process.env.OUT ?? new URL('../data/', import.meta.url).pathname
mkdirSync(OUT, { recursive: true })
const save = (name: string, data: unknown) => writeFileSync(`${OUT}/${name}.json`, JSON.stringify(data))
const cities: any[] = CITIES.map(([id, name, cc, lat, lon, tz, ap, land, tags, nights, nightly, food, transit]) => ({ id, name, cc, lat, lon, tz, airports: ap ? ap.split(',') : [], land, tags: tags.split(','), nights, nightly, food, transit, climate: [] }))
// --- ground geometry: rail on real tracks (BRouter over OSM), roads (Valhalla over OSM)
const at = (id: string) => cities.find((c) => c.id === id)
const STATIONS: Record<string, [number, number]> = { tokyo: [139.7671, 35.6812], kyoto: [135.7588, 34.9858], osaka: [135.5001, 34.7334], hiroshima: [132.4757, 34.3976], kanazawa: [136.6480, 36.5780], madrid: [-3.6907, 40.4066], barcelona: [2.1404, 41.3793], paris: [2.3730, 48.8443], london: [-0.1262, 51.5315], milan: [9.2050, 45.4865], rome: [12.5020, 41.9010], florence: [11.2480, 43.7764], venice: [12.3200, 45.4412], zurich: [8.5392, 47.3779], berlin: [13.3695, 52.5250], munich: [11.5580, 48.1405], vienna: [16.3760, 48.1850], prague: [14.4360, 50.0830], budapest: [19.0840, 47.5003], amsterdam: [4.9003, 52.3791] }
const ground: Record<string, any> = {}
const km = (a: any, b: any) => { const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) }
async function buildGround(attempts: number) {
  for (const [a, b, minutes, usd] of FERRY) ground[`ferry:${a}:${b}`] = { minutes, usd }
  for (const [a, b, minutes, usd] of RAIL) {
    const A = STATIONS[a] ?? [at(a).lon, at(a).lat], B = STATIONS[b] ?? [at(b).lon, at(b).lat]
    const leg: any = { minutes, usd }
    await tryOr(`rail ${a}-${b}`, undefined, async () => {
      const f = JSON.parse(await get(`https://brouter.de/brouter?lonlats=${A.join(',')}|${B.join(',')}&profile=rail&alternativeidx=0&format=geojson`, undefined, 3000, attempts)).features[0]
      const length = +f.properties['track-length'] / 1000
      if (length > km(A, B) * 1.9 + 15) throw new Error(`implausible detour ${length} km`)
      leg.km = Math.round(length)
      leg.path = simplify(f.geometry.coordinates.map((c: number[]) => [round(c[0], 4), round(c[1], 4)]), 0.004)
    })
    ground[`rail:${a}:${b}`] = leg
  }
  const decode = (s: string) => { const out: number[][] = []; let i = 0, y = 0, x = 0; const next = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5 } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1 }; while (i < s.length) { y += next(); x += next(); out.push([round(x / 1e6, 4), round(y / 1e6, 4)]) } return out }
  for (const [a, b] of ROADS) await tryOr(`road ${a}-${b}`, undefined, async () => {
    const t = JSON.parse(await get('https://valhalla1.openstreetmap.de/route', JSON.stringify({ locations: [at(a), at(b)].map((c) => ({ lat: c.lat, lon: c.lon })), costing: 'auto', directions_type: 'none' }), 2000, attempts && 4)).trip
    ground[`road:${a}:${b}`] = { minutes: Math.round(t.summary.time / 60), km: Math.round(t.summary.length), path: simplify(decode(t.legs[0].shape), 0.001) }
  })
}
await buildGround(0) // cached legs first, so the app has them while the rest downloads
failures.length = 0
save('cities', cities); save('airports', airports); save('ground', ground)

// --- cities, climate, places
const places: any[] = [], restaurants: any[] = []
const FIRST = ['tokyo', 'kyoto', 'osaka', 'bogota', 'zurich', 'lucerne', 'interlaken', 'milan', 'como', 'madrid', 'paris', 'rome', 'san-francisco']
const priority = (id: string) => (FIRST.includes(id) ? FIRST.indexOf(id) : 99)
for (const { id, lat, lon } of cities.toSorted((a, b) => priority(a.id) - priority(b.id))) {
  console.log(id)
  const climate = await tryOr('climate ' + id, [] as any[], async () => {
    const d = JSON.parse(await get(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=2023-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=UTC`, undefined, 6000)).daily
    return Array.from({ length: 12 }, (_, m) => {
      const ix = d.time.flatMap((t: string, i: number) => (+t.slice(5, 7) === m + 1 ? [i] : []))
      const avg = (a: number[]) => ix.reduce((s: number, i: number) => s + a[i], 0) / ix.length
      return { hi: round(avg(d.temperature_2m_max), 1), lo: round(avg(d.temperature_2m_min), 1), wetDays: Math.round(ix.filter((i: number) => d.precipitation_sum[i] >= 1).length / 3) }
    })
  })
  at(id).climate = climate
  const found = await tryOr('places ' + id, [] as any[], () => wikidata(lat, lon, wide.has(id) ? 25 : 11))
  if (found.length) await tryOr('osm ' + id, undefined, async () => {
    const box = wide.has(id) ? 0.35 : 0.2
    for (const e of await overpass(`[out:json][timeout:90];nwr["wikidata"~"^(${found.map((p: any) => p.id).join('|')})$"](${lat - box},${lon - box * 1.4},${lat + box},${lon + box * 1.4});out tags center;`)) {
      const p = found.find((x: any) => x.id === e.tags.wikidata)
      p.hours ??= e.tags.opening_hours; p.website ??= e.tags.website; p.wheelchair ??= e.tags.wheelchair; p.fee ??= e.tags.fee
    }
  })
  places.push(...found.map((p: any) => ({ ...p, cityId: id })))
  restaurants.push(...await tryOr('food ' + id, [] as any[], async () => {
    const els = await overpass(`[out:json][timeout:60];nwr["amenity"~"^(restaurant|cafe)$"]["cuisine"]["opening_hours"]["name"](around:${wide.has(id) ? 5000 : 3500},${lat},${lon});out tags center 400;`)
    const score = (t: any) => (t.wikidata ? 3 : 0) + (t.website ? 2 : 0) + (t['name:en'] ? 1 : 0) + (t.brand ? -6 : 0) + (t['diet:vegetarian'] || t['diet:vegan'] ? 2 : 0) + (t.cuisine.match(/burger|chicken|sandwich|coffee_shop/) ? -2 : 0)
    return els.filter((e) => !/fast_food/.test(e.tags.amenity)).sort((a, b) => score(b.tags) - score(a.tags) || a.id - b.id).slice(0, 24).map((e) => ({
      id: `${e.type[0]}${e.id}`, cityId: id, name: e.tags['name:en'] ?? e.tags.name, ...center(e), cuisine: e.tags.cuisine.split(';').slice(0, 3).map((x: string) => x.trim()), hours: e.tags.opening_hours,
      diet: ['vegetarian', 'vegan', 'gluten_free', 'halal', 'kosher'].filter((d) => ['yes', 'only'].includes(e.tags['diet:' + d])), wheelchair: e.tags.wheelchair, website: e.tags.website, reservation: e.tags.reservation,
    }))
  }))
  save('cities', cities); save('places', places.map((p) => ({ ...p, img: undefined }))); save('restaurants', restaurants)
}
await buildGround(2)
save('ground', ground)
await tryOr('images', undefined, () => images(places))
for (const p of places) delete p.img

// Spanish names and descriptions, fetched by the browser only when the interface is in Spanish
const spanish: Record<string, [string, string]> = {}
for (let i = 0; i < places.length; i += 50) await tryOr('names ' + i, undefined, async () => {
  const j = JSON.parse(await get('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|descriptions&languages=es&ids=' + places.slice(i, i + 50).map((p) => p.id).join('|')))
  for (const e of Object.values<any>(j.entities)) if (e.labels?.es || e.descriptions?.es) spanish[e.id] = [e.labels?.es?.value ?? '', e.descriptions?.es?.value ?? '']
})
writeFileSync(process.env.OUT ? `${OUT}/places.es.json` : new URL('../public/places.es.json', import.meta.url).pathname, JSON.stringify(spanish))

save('cities', cities); save('places', places); save('restaurants', restaurants)
save('manifest', { builtAt: today, counts: { cities: cities.length, places: places.length, restaurants: restaurants.length, airports: Object.keys(airports).length, ground: Object.keys(ground).length }, failures })
console.log('done', { places: places.length, withHours: places.filter((p) => p.hours).length, withImages: places.filter((p) => p.image).length, restaurants: restaurants.length }, failures)
