// Builds public/guide/<city>.json from Wikivoyage: activities, tour operators, food and places to stay recommended by travellers.
// Text is CC BY-SA 4.0. It is trimmed here, and every file keeps the link to its article.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { CITIES } from '../data/seed.ts'
import { listings } from './wikitext.ts'

const CACHE = new URL('../.cache/', import.meta.url).pathname, OUT = new URL('../public/guide/', import.meta.url).pathname
mkdirSync(CACHE, { recursive: true }); mkdirSync(OUT, { recursive: true })
const API = 'https://en.wikivoyage.org/w/api.php?format=json&'
const TITLE: Record<string, string> = { cartagena: 'Cartagena (Colombia)', 'san-jose-cr': 'San José (Costa Rica)', santiago: 'Santiago de Chile', 'new-york': 'New York City', bali: 'Ubud', geneva: 'Geneva', granada: 'Granada (Spain)', valencia: 'Valencia', 'san-andres': 'San Andrés', queenstown: 'Queenstown (New Zealand)', oaxaca: 'Oaxaca (city)', phuket: 'Phuket Town', guadalajara: 'Guadalajara', cali: 'Cali', antigua: 'Antigua Guatemala', santorini: 'Santorini', mallorca: 'Palma de Mallorca', 'da-nang': 'Hoi An', 'hong-kong': 'Hong Kong', zanzibar: 'Zanzibar City', 'panama-city': 'Panama City', salvador: 'Salvador', 'la-paz': 'La Paz', 'santa-marta': 'Santa Marta', washington: 'Washington, D.C.', naples: 'Naples', split: 'Split' }
// Places whose listings are filed under other articles
const EXTRA: Record<string, string[]> = { phuket: ['Patong', 'Kata', 'Karon', 'Kamala'], santorini: ['Fira', 'Oia (Greece)', 'Perissa', 'Imerovigli'], 'new-york': ['Financial District', 'SoHo', 'Greenwich Village', 'Chelsea', 'Midtown', 'Theater District', 'Upper West Side', 'Upper East Side', 'Central Park', 'East Village', 'Lower East Side'].map((x) => `Manhattan/${x}`) }
const known: { cityId: string }[] = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'))
const LIMIT: Record<string, number> = { do: 26, eat: 18, drink: 10, sleep: 18, buy: 8 }

async function get(query: string): Promise<any> {
  const file = CACHE + createHash('sha1').update('wv' + query).digest('hex')
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  for (let attempt = 1; ; attempt++) {
    await new Promise((r) => setTimeout(r, 4000 * attempt))
    const r = await fetch(API + query, { headers: { 'user-agent': 'atlas-local-dev/0.1' }, signal: AbortSignal.timeout(60_000) })
    if (r.ok) { const text = await r.text(); writeFileSync(file, text); return JSON.parse(text) }
    if (attempt === 6) throw new Error(`${r.status} ${query}`)
    await new Promise((done) => setTimeout(done, 1000 * Math.min(120, Number(r.headers.get('retry-after')) || 20 * attempt)))
  }
}
type Page = { title: string; text: string; at: string }
/** Several articles in one request: the service asks for few, large calls. */
async function read(titles: string[]): Promise<Page[]> {
  if (!titles.length) return []
  const q = (await get(`action=query&prop=revisions&rvprop=content|timestamp&rvslots=main&redirects=1&titles=${encodeURIComponent(titles.join('|'))}`)).query
  return Object.values<any>(q.pages).flatMap((p) => (p.revisions ? [{ title: p.title, text: p.revisions[0].slots.main['*'], at: p.revisions[0].timestamp }] : []))
}

for (const [id, name] of CITIES) {
  try {
    const [main] = await read([TITLE[id] ?? name.split(',')[0]])
    if (!main) { console.log('MISSING', id, name); continue }
    // Large cities keep their listings in one article per district. The service counts redirects before filtering them, so a small limit returns almost nothing
    const districts = (await get(`action=query&list=allpages&apnamespace=0&apfilterredir=nonredirects&aplimit=500&apprefix=${encodeURIComponent(main.title + '/')}`)).query.allpages.map((p: any) => p.title as string).slice(0, 40)
    // Some cities name their districts freely and list them in the article's region table
    const table = districts.length > 2 ? [] : [...main.text.matchAll(/region\d+name\s*=\s*\[\[([^\]|#]+)/g)].map((m) => m[1].trim())
    const pages = [main, ...(await read([...new Set([...districts, ...table, ...(EXTRA[id] ?? [])])]))]
    // Sights come from Wikidata, except where it knows too few
    const sparse = known.filter((p) => p.cityId === id).length < 12
    const all = pages.flatMap((p) => listings(p.text).flatMap((l) => (l.type !== 'see' ? [{ ...l, page: p.title }] : sparse ? [{ ...l, type: 'do', page: p.title }] : [])))
    const seen = new Set<string>()
    const items = Object.keys(LIMIT).flatMap((type) => all.filter((l) => l.type === type && l.text.length > 24 && !seen.has(l.name.toLowerCase()) && !!seen.add(l.name.toLowerCase()))
      .sort((a, b) => b.score - a.score).slice(0, LIMIT[type])).map((l, i) => ({ ...l, id: `wv-${id}-${i}`, score: undefined }))
    writeFileSync(`${OUT}${id}.json`, JSON.stringify({ title: main.title, revised: pages.map((p) => p.at).sort().at(-1)!.slice(0, 10), items }))
    console.log(id, main.title, pages.length, Object.fromEntries(Object.keys(LIMIT).map((k) => [k, items.filter((i) => i.type === k).length])), 'tours', items.filter((i) => i.tour).length)
  } catch (e) { console.log('FAILED', id, String(e)) }
}
