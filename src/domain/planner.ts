import { budget } from './budget.ts'
import { distanceKm } from './geo.ts'
import { convert, format, major, usd } from './money.ts'
import { demoSlice, partyCents } from './providers.ts'
import { addDays } from './time.ts'
import { defaultLeg, fitNights, freeSlot, itemFromChoice, pickStay, quoteFlights, uid } from './trip.ts'
import { planStop } from './optimize.ts'
import { SCHEMA_VERSION, type Choice, type City, type FlightOffer, type Interest, type Mode, type Money, type Msg, type Rates, type Road, type Stop, type Trip } from './types.ts'
import { bundledRates, cities, city, gateway } from './world.ts'

export type Constraints = {
  intent: 'trip' | 'explore'; originId: string; cityIds: string[]; region?: string; start: string; days: number; travelers: number; children: number
  budget: Money | null; strict: boolean; interests: Interest[]; road: boolean; maxFlightHours?: number; maxStops?: number; stepFree: boolean
  assumptions: Msg[]; questions: Msg[]; unsupported: Msg[]; picks?: Choice[]
}

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const COUNTRY: Record<string, [string[], string]> = {
  CO: [['colombia'], 'Colombia'], MX: [['mexico'], 'Mexico'], CU: [['cuba'], 'Cuba'], DO: [['dominican republic', 'republica dominicana'], 'Dominican Republic'], CR: [['costa rica'], 'Costa Rica'], PE: [['peru'], 'Peru'], EC: [['ecuador'], 'Ecuador'], AR: [['argentina'], 'Argentina'], CL: [['chile'], 'Chile'], BR: [['brazil', 'brasil'], 'Brazil'],
  US: [['united states', 'usa', 'estados unidos'], 'United States'], GB: [['england', 'united kingdom', 'inglaterra', 'uk'], 'United Kingdom'], FR: [['france', 'francia'], 'France'], ES: [['spain', 'espana'], 'Spain'], PT: [['portugal'], 'Portugal'], IT: [['italy', 'italia'], 'Italy'], CH: [['switzerland', 'suiza'], 'Switzerland'], NL: [['netherlands', 'holland', 'holanda'], 'Netherlands'], DE: [['germany', 'alemania'], 'Germany'], AT: [['austria'], 'Austria'], CZ: [['czech', 'chequia'], 'Czechia'], HU: [['hungary', 'hungria'], 'Hungary'], GR: [['greece', 'grecia'], 'Greece'], TR: [['turkey', 'turkiye', 'turquia'], 'Türkiye'],
  MA: [['morocco', 'marruecos'], 'Morocco'], EG: [['egypt', 'egipto'], 'Egypt'], ZA: [['south africa', 'sudafrica'], 'South Africa'], AE: [['emirates', 'emiratos'], 'United Arab Emirates'], JP: [['japan', 'japon'], 'Japan'], KR: [['korea', 'corea'], 'South Korea'], TH: [['thailand', 'tailandia'], 'Thailand'], KH: [['cambodia', 'camboya'], 'Cambodia'], VN: [['vietnam'], 'Vietnam'], SG: [['singapore', 'singapur'], 'Singapore'], ID: [['indonesia'], 'Indonesia'], AU: [['australia'], 'Australia'], NZ: [['new zealand', 'nueva zelanda'], 'New Zealand'],
  CA: [['canada'], 'Canada'], PA: [['panama'], 'Panama'], GT: [['guatemala'], 'Guatemala'], BO: [['bolivia'], 'Bolivia'], UY: [['uruguay'], 'Uruguay'], IE: [['ireland', 'irlanda'], 'Ireland'], BE: [['belgium', 'belgica'], 'Belgium'], DK: [['denmark', 'dinamarca'], 'Denmark'], SE: [['sweden', 'suecia'], 'Sweden'], NO: [['norway', 'noruega'], 'Norway'], IS: [['iceland', 'islandia'], 'Iceland'], PL: [['poland', 'polonia'], 'Poland'], HR: [['croatia', 'croacia'], 'Croatia'],
  KE: [['kenya', 'kenia'], 'Kenya'], TZ: [['tanzania'], 'Tanzania'], JO: [['jordan', 'jordania'], 'Jordan'], QA: [['qatar', 'catar'], 'Qatar'], IN: [['india'], 'India'], NP: [['nepal'], 'Nepal'], LK: [['sri lanka'], 'Sri Lanka'], MY: [['malaysia', 'malasia'], 'Malaysia'], LA: [['laos'], 'Laos'], TW: [['taiwan'], 'Taiwan'], HK: [['hong kong sar'], 'Hong Kong'], CN: [['china'], 'China'],
}
export const countryName = (cc: string) => COUNTRY[cc]?.[1] ?? cc
export const REGIONS: Record<string, { words: string[]; cc: string[] }> = {
  Europe: { words: ['europe', 'europa'], cc: ['GB', 'FR', 'ES', 'PT', 'IT', 'CH', 'NL', 'DE', 'AT', 'CZ', 'HU', 'GR', 'TR', 'IE', 'BE', 'DK', 'SE', 'NO', 'IS', 'PL', 'HR'] },
  'Southeast Asia': { words: ['southeast asia', 'sudeste asiatico'], cc: ['TH', 'KH', 'VN', 'SG', 'ID', 'MY', 'LA'] },
  Asia: { words: ['asia'], cc: ['JP', 'KR', 'TH', 'KH', 'VN', 'SG', 'ID', 'AE', 'MY', 'LA', 'IN', 'NP', 'LK', 'TW', 'HK', 'CN', 'JO', 'QA'] },
  'South America': { words: ['south america', 'sudamerica', 'suramerica'], cc: ['CO', 'PE', 'EC', 'AR', 'CL', 'BR', 'BO', 'UY'] },
  'North America': { words: ['north america', 'norteamerica'], cc: ['US', 'CA', 'MX'] },
  'Central America': { words: ['central america', 'centroamerica'], cc: ['CR', 'PA', 'GT'] },
  Caribbean: { words: ['caribbean', 'caribe'], cc: ['CU', 'DO'] },
  Africa: { words: ['africa'], cc: ['MA', 'EG', 'ZA', 'KE', 'TZ'] },
  Oceania: { words: ['oceania'], cc: ['AU', 'NZ'] },
}
const ALIAS: Record<string, string[]> = { 'new-york': ['nyc', 'nueva york'], 'mexico-city': ['cdmx', 'ciudad de mexico'], bali: ['bali', 'ubud'], london: ['londres'], rome: ['roma'], florence: ['florencia'], venice: ['venecia'], milan: ['milano'], paris: [], tokyo: ['tokio'], kyoto: ['kioto'], lisbon: ['lisboa'], seville: ['sevilla'], prague: ['praga'], vienna: ['viena'], berlin: [], munich: ['munchen'], athens: ['atenas'], istanbul: ['estambul'], marrakech: ['marrakesh'], cairo: ['el cairo'], 'cape-town': ['ciudad del cabo'], seoul: ['seul'], havana: ['la habana'], singapore: ['singapur'], 'san-francisco': ['sf'], geneva: ['ginebra'], zurich: ['zurich'], amsterdam: [], 'san-jose-cr': ['san jose'], rio: ['rio'], 'ho-chi-minh': ['saigon', 'ho chi minh'], 'new-orleans': ['nueva orleans'], 'panama-city': ['ciudad de panama'], edinburgh: ['edimburgo'], brussels: ['bruselas'], bruges: ['brujas'], copenhagen: ['copenhague'], stockholm: ['estocolmo'], krakow: ['cracovia'], mallorca: ['mallorca', 'palma'], nice: ['niza'], naples: ['napoles'], salzburg: ['salzburgo'], delhi: ['nueva delhi', 'new delhi'], mumbai: ['bombay'], kathmandu: ['katmandu'], beijing: ['pekin'], 'da-nang': ['da nang', 'hoi an'], iguazu: ['iguazu', 'iguazu falls', 'cataratas'], 'san-andres': ['isla de san andres'], pereira: ['eje cafetero', 'salento'], antigua: ['antigua'], sydney: ['sidney'] }
// Also ordinary English words, so they count as cities only when written with a capital
const COMMON_WORDS = new Set(['nice', 'split'])
const WORDS: Record<Interest, RegExp> = {
  beach: /beach|playa|coast|sea\b/, mountain: /mountain|montan|alps|alpes|ski/, urban: /\bcity break|urban|skyline/, nature: /nature|naturaleza|hik|national park|wildlife/, food: /food|eat|gastronom|cuisine|comida|comer|restaurant/, nightlife: /nightlife|party|clubs|fiesta/, culture: /cultur|museum|art\b|arte|temple/, history: /histor|ancient|ruins/, shopping: /shop|compras/, adventure: /adventur|aventura|trek|surf|diving|backpack|mochil/, family: /family|kids|children|familia|ninos|hijos/, romantic: /romantic|honeymoon|anniversary|luna de miel/, remote: /remote work|digital nomad|work from|coworking|trabaj\w* remoto/,
}
const MONTHS = [['january', 'enero'], ['february', 'febrero'], ['march', 'marzo'], ['april', 'abril'], ['may', 'mayo'], ['june', 'junio'], ['july', 'julio'], ['august', 'agosto'], ['september', 'septiembre'], ['october', 'octubre'], ['november', 'noviembre'], ['december', 'diciembre']]
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, un: 1, una: 1, two: 2, dos: 2, three: 3, tres: 3, four: 4, cuatro: 4, five: 5, cinco: 5, six: 6, seis: 6, seven: 7, siete: 7, eight: 8, ocho: 8, ten: 10, diez: 10, twelve: 12 }
const N = `(\\d{1,3}|${Object.keys(NUM).join('|')})`
const num = (s: string) => NUM[s] ?? +s

/** Shortest loop from home through every city and back, by distance. Exact up to 7 cities, nearest neighbour beyond. */
export function orderRoute(ids: string[], originId: string): string[] {
  const home = city(originId), km = (a: string, b: string) => distanceKm(city(a), city(b))
  if (ids.length > 7) { const left = [...ids], out: string[] = []; let at = originId; while (left.length) { left.sort((a, b) => km(at, a) - km(at, b)); at = left.shift()!; out.push(at) } return out }
  let best = ids, least = Infinity
  const walk = (path: string[], left: string[], sum: number) => {
    if (sum >= least) return
    if (!left.length) { const total = sum + (path.length ? distanceKm(city(path.at(-1)!), home) : 0); if (total < least) { least = total; best = path } return }
    for (const id of left) walk([...path, id], left.filter((x) => x !== id), sum + (path.length ? km(path.at(-1)!, id) : distanceKm(home, city(id))))
  }
  walk([], ids, 0)
  return best
}

/** Deterministic reading of a trip request in English or Spanish. It never guesses silently: every default is returned as an assumption. */
export function parseRequest(text: string, now = new Date(), home = 'bogota', currency = 'USD'): Constraints {
  const s = ` ${plain(text)} `
  const assumptions: Msg[] = [], questions: Msg[] = [], unsupported: Msg[] = []
  const names = cities.flatMap((c) => [plain(c.name), plain(c.name.split(',')[0]), c.id.replace(/-cr$/, '').replaceAll('-', ' '), ...(ALIAS[c.id] ?? [])].map((w) => ({ id: c.id, w })))
  const mentions = [...new Set(names.map((n) => n.w))].flatMap((w) => { const at = s.search(new RegExp(`\\b${w}\\b`)); return at < 0 || (COMMON_WORDS.has(w) && !new RegExp(`(?<=\\S )\\b${w[0].toUpperCase()}${w.slice(1)}\\b`).test(text)) ? [] : [{ id: names.find((n) => n.w === w)!.id, at, end: at + w.length }] }).sort((a, b) => a.at - b.at)
  const places = [...names.map((n) => n.w), ...Object.values(COUNTRY).flatMap(([w]) => w)].join('|')
  const originHit = mentions.find((m) => /\b(from|desde|leaving|departing|saliendo de)\s+$/.test(s.slice(0, m.at))) ?? mentions.slice(0, 1).find((m) => new RegExp(`^\\s*(to|a|hasta|->|→|-)\\s*(${places})\\b`).test(s.slice(m.end)))
  const originId = originHit?.id ?? home
  if (!originHit) assumptions.push(['Leaving from {city}', { city: city(originId).name }])
  let cityIds = [...new Set(mentions.map((m) => m.id))].filter((id) => id !== originHit?.id)

  const dur = s.match(new RegExp(`\\b${N}[\\s-]*(day|dia|week|semana|month|mes|night|noche)`))
  const unit = dur && ({ day: 1, dia: 1, week: 7, semana: 7, month: 30, mes: 30, night: 1, noche: 1 })[dur[2]]!
  let days = dur ? Math.max(1, Math.min(120, num(dur[1]) * unit! + (/night|noche/.test(dur[2]) ? 1 : 0))) : 0

  let start: string | null = s.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null
  if (start && (Number.isNaN(Date.parse(start)) || Date.parse(start) < now.getTime() - 864e5)) start = null
  if (!start) {
    // "may" is also a verb, so months only count after a preposition or with a day number
    const m = MONTHS.findIndex((w) => new RegExp(`\\b(in|en|para|during|for|early|late|mid|next|of|de|\\d{1,2}(st|nd|rd|th)?)\\s+(${w.join('|')})\\b|\\b(${w.join('|')})\\s+\\d{1,2}\\b`).test(s))
    if (m >= 0) {
      const d = +(s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of |de )?(?:${MONTHS[m].join('|')})`))?.[1] ?? s.match(new RegExp(`(?:${MONTHS[m].join('|')})\\s+(\\d{1,2})\\b`))?.[1] ?? 10)
      const year = now.getUTCFullYear() + (Date.UTC(now.getUTCFullYear(), m, d) < now.getTime() + 3 * 864e5 ? 1 : 0)
      start = new Date(Date.UTC(year, m, Math.min(d, 28))).toISOString().slice(0, 10)
    } else {
      start = addDays(now.toISOString().slice(0, 10), 75)
      assumptions.push(['Dates are open, starting {date}', { date: start }])
    }
  }

  // The named currency wins over the sign: "$12 millones de pesos" is pesos
  const amount = s.match(/()\b(\d[\d.,]*)\s*(k|million|millones|millon|mil)?\s*(?:de\s+)?(usd|dollars|dolares|eur|euros|gbp|pounds|cop|pesos|jpy|yen)\b/)
    ?? s.match(/(?:(us\$|\$|€|£|usd|eur|gbp|cop|jpy)\s*)(\d[\d.,]*)\s*(k|million|millones|millon|mil|m)?\b/) ?? s.match(/()\b(\d[\d.,]*)\s*(million|millones|millon)\b/)
  let money: Money | null = null
  if (amount) {
    const raw = amount[2].replace(/[.,]$/, ''), clean = /[.,]\d{1,2}$/.test(raw) ? raw.replace(/[.,](?=\d{3})/g, '').replace(',', '.') : raw.replace(/[.,]/g, '')
    const mult = { k: 1e3, mil: 1e3, m: 1e6, million: 1e6, millones: 1e6, millon: 1e6 }[amount[3] ?? ''] ?? 1
    const tag = amount[1] || amount[4] || '$'
    const cur = /€|eur/.test(tag) ? 'EUR' : /£|gbp|pound/.test(tag) ? 'GBP' : /cop|pesos/.test(tag) ? 'COP' : /jpy|yen/.test(tag) ? 'JPY' : 'USD'
    // A bare $ is the local peso or dollar when the amount makes sense as a trip budget in it, US dollars otherwise
    const value = +clean * mult, rate = bundledRates.rates[currency], bare = tag === '$' && !!rate && format({ amount: 0, currency }, 'en').includes('$') && value / rate >= 300
    money = major(value, bare ? currency : cur)
    if (tag === '$' && currency !== 'USD') assumptions.push(['Your budget is read as {x}', { x: money.currency }])
  } else assumptions.push(['No budget given, so none is enforced'])

  const kids = +(s.match(/(\d+)\s*(?:kids|children|ninos|hijos)/)?.[1] ?? 0)
  const party = s.match(new RegExp(`\\b${N}\\s*(?:people|persons|adults|travell?ers|friends|personas|adultos|amigos|viajeros)`)) ?? s.match(new RegExp(`(?:for|of|para|somos)\\s+${N}\\s*(?=[.,]|\\s*$|people|personas)`))
  let travelers = party ? num(party[1]) : /couple|my (wife|husband|partner|girlfriend|boyfriend)|pareja|esposa|esposo|novia|novio|honeymoon|romantic/.test(s) ? 2 : 1
  if (!party) assumptions.push(['{n} traveller', { n: travelers }])
  travelers = Math.max(1, Math.min(12, travelers))

  const interests = (Object.keys(WORDS) as Interest[]).filter((k) => WORDS[k].test(s))
  const road = /road ?trip|by car|drive through|driving|en carro|en coche|por carretera/.test(s)
  const cc = Object.entries(COUNTRY).filter(([, [w]]) => w.some((x) => new RegExp(`\\b${x}\\b`).test(s))).map(([k]) => k)
  let region = Object.keys(REGIONS).find((k) => REGIONS[k].words.some((w) => new RegExp(`\\b${w}\\b`).test(s)))
  if (/formula (1|one)|\bf1\b|concert|festival|world cup|marathon|partido/.test(s)) unsupported.push(['Race and event dates are not read from your request. With a Ticketmaster key, each city lists the events on your dates'])
  if (/visa/.test(s)) unsupported.push(['Visa rules are not evaluated. See the official links in Prepare.'])

  const explore = /cheapest|where (can|should|could)|destinations|anywhere|find (me )?(warm|cheap|a )|baratos|a donde|adonde/.test(s) || (!cityIds.length && !cc.length)
  if (!days) { days = cityIds.length ? Math.min(30, cityIds.reduce((n, id) => n + city(id).nights, 0) + 2) : 10; assumptions.push(['{n} days long', { n: days }]) }
  if (!explore && !cityIds.length) {
    // A country becomes its best-matching cities, as many as the days comfortably allow
    const max = Math.max(1, Math.floor((days - 2) / 3.2))
    const score = (c: City, i: number) => c.tags.filter((t) => interests.includes(t as Interest)).length - i * 0.4
    // One turn per country, so three countries never become three cities of the first one
    const turns = cc.map((k) => cities.filter((c) => c.cc === k && c.id !== originId).map((c, i) => ({ c, v: score(c, i) })).sort((a, b) => b.v - a.v).map((x) => x.c.id))
    const pool = Array.from({ length: 5 }, (_, i) => turns.map((t) => t[i])).flat().filter((id): id is string => !!id).slice(0, Math.min(Math.max(max, Math.min(cc.length, days - 2)), 6))
    cityIds = cc.length > 1 ? orderRoute(pool, originId) : pool
    if (road && cc.includes('CH') && days >= 9) cityIds = [...new Set([...cityIds, 'milan', 'como'])]
    assumptions.push(['Cities picked for you: {list}. Change them freely.', { list: cityIds.map((id) => city(id).name).join(', ') }])
  }
  // A road trip that starts at home drives out and back: the origin is the first and the last stop
  if (road && !explore && cityIds.length && city(originId).land === city(cityIds[0]).land) cityIds = [originId, ...cityIds.slice(0, 7), originId]
  if (cc.length && explore && !region) region = countryName(cc[0])
  if (!explore && cityIds.length > Math.max(1, days - 2)) questions.push(['{n} cities do not fit in {d} days. Which ones matter most?', { n: cityIds.length, d: days }])
  if (!explore && !money) questions.push(['What total budget should the plan respect?'])
  return {
    intent: explore ? 'explore' : 'trip', originId, cityIds: cityIds.slice(0, 9), region, start, days, travelers, children: Math.min(kids, 11), budget: money, strict: /\b(under|max|maximum|at most|no more than|less than|strict|menos de|maximo|hasta)\b/.test(s), interests, road,
    maxFlightHours: s.match(/(?:under|max|less than|menos de)\s+(\d+)\s*(?:h\b|hour|hora)/)?.[1] ? +s.match(/(?:under|max|less than|menos de)\s+(\d+)\s*(?:h\b|hour|hora)/)![1] : undefined,
    maxStops: /nonstop|non-stop|direct flight|vuelo directo/.test(s) ? 0 : undefined, stepFree: /wheelchair|step-?free|accessible|silla de ruedas|accesible/.test(s), assumptions, questions, unsupported,
  }
}

export const DEFAULT_ROAD: Road = { vehicle: 'rental', fuel: 'petrol', per100km: 7, fuelPrice: usd(1.9), rangeKm: 600, maxDailyMinutes: 300, avoidTolls: false, avoidFerries: false, rentalPerDay: usd(62), parkingPerNight: usd(18) }

/** Largest-remainder split of nights, at least one each. */
export function splitNights(ids: string[], total: number): number[] {
  if (ids.length > total) throw new RangeError('Fewer nights than destinations')
  const w = ids.map((id) => city(id).nights), sum = w.reduce((a, b) => a + b, 0)
  const share = w.map((x) => 1 + (x / sum) * (total - ids.length)), out = share.map(Math.floor)
  const order = share.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0])
  for (let k = 0, left = total - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k][1]]++
  return out
}

export function createTrip(c: Constraints, rates: Rates): Trip {
  const travelers = Array.from({ length: c.travelers + c.children }, (_, i) => ({ id: uid('p'), name: i < c.travelers ? `Traveller ${i + 1}` : `Child ${i - c.travelers + 1}`, type: i < c.travelers ? ('adult' as const) : ('child' as const) })).slice(0, 12)
  const id = uid('trip')
  const countries = [...new Set(c.cityIds.map((x) => countryName(city(x).cc)))]
  let t: Trip = {
    schema: SCHEMA_VERSION, id, groupId: id, name: `${countries.slice(0, 2).join(' and ') || 'New trip'}, ${c.days} days`, updatedAt: new Date().toISOString(), originId: c.originId, start: c.start, days: c.days, returnHome: true, travelers,
    budget: c.budget ?? usd(0), budgetStrict: c.strict && !!c.budget, contingencyPct: 5, interests: c.interests, stepFree: c.stepFree, cabin: 'economy', foodLevel: 100, stops: [], legs: [], flight: null, flightLocked: false, items: [], expenses: [], paid: [], rejected: [], road: c.road ? DEFAULT_ROAD : null,
  }
  if (!c.cityIds.length) return t
  const base = t
  const nights = splitNights(c.cityIds, Math.max(c.cityIds.length, c.days - 1))
  const compose = (tier: 1 | 2 | 3, flight: FlightOffer | null): Trip => {
    const stops: Stop[] = c.cityIds.map((cityId, i) => ({ id: uid('stop'), cityId, nights: nights[i], locked: false, stay: pickStay(t, cityId, tier) }))
    let date = c.start
    const legs = stops.slice(1).map((s, i) => { date = addDays(date, stops[i].nights); return defaultLeg(stops[i].cityId, s.cityId, date, c.road ? 'drive' : undefined) })
    return { ...base, stops, legs, flight }
  }
  const offers = quoteFlights(compose(2, null))
  // Prefer comfort, step down only as far as the budget demands
  const rankable = offers.filter((o) => !o.selfTransfer)
  const tries: [1 | 2 | 3, FlightOffer | null][] = [[2, rankable.find((o) => o.id.includes('balanced')) ?? rankable[0] ?? null], [2, rankable.at(-1) ?? null], [1, rankable.find((o) => o.id.includes('balanced')) ?? null], [1, rankable.at(-1) ?? null]]
  for (const [tier, flight] of tries) {
    let next = compose(tier, flight)
    try { next = fitNights(next) } catch { /* shown as a conflict with a fix */ }
    // What the traveller picked goes in first; suggestions only fill what is left
    for (const p of c.picks ?? []) {
      const stop = next.stops.find((s) => s.cityId === p.cityId), item = stop && itemFromChoice(p, stop.id), at = item && freeSlot(next, stop.id, item)
      if (item) next = { ...next, items: [...next.items, { ...item, ...(at ?? { day: 0, start: 600 }) }] }
    }
    t = next.stops.reduce((x, s) => planStop(x, s.id), next)
    if (!c.budget || budget(t, rates).total.amount <= c.budget.amount) break
  }
  if (!c.budget) t = { ...t, budget: usd(Math.ceil(budget(t, rates).total.amount / 100 / 100) * 100) }
  return t
}

// ---------------------------------------------------------------- explore anywhere
export type Candidate = { city: City; total: Money; flight: Money; stay: Money; daily: Money; hours: number; stops: number; km: number; hi?: number; lo?: number; wetDays?: number; score: number; within: boolean; reasons: Msg[] }
export type ExploreQuery = Pick<Constraints, 'originId' | 'start' | 'days' | 'travelers' | 'children' | 'budget' | 'interests' | 'region' | 'maxFlightHours' | 'maxStops'> & { warm?: boolean; sort?: 'match' | 'price' | 'time' }

/** Ranks every bundled city with demonstration fares and estimated daily costs. No provider is queried. */
export function explore(q: ExploreQuery, rates: Rates): Candidate[] {
  const o = city(q.originId), from = gateway(o).code, back = addDays(q.start, q.days - 1), month = +q.start.slice(5, 7) - 1
  const region = q.region ? (REGIONS[q.region]?.cc ?? Object.keys(COUNTRY).filter((k) => COUNTRY[k][1] === q.region)) : null
  const cur = q.budget?.currency ?? 'USD', party = q.travelers + q.children, nights = Math.max(1, q.days - 1), roomCount = Math.ceil(party / 2)
  const out: Candidate[] = []
  for (const c of cities) {
    if (c.id === o.id || (region && !region.includes(c.cc))) continue
    const to = gateway(c).code
    if (to === from) continue
    const go = demoSlice(from, to, q.start).filter((x) => x.kind !== 'self' && x.stops <= (q.maxStops ?? 9)), ret = demoSlice(to, from, back).filter((x) => x.kind !== 'self' && x.stops <= (q.maxStops ?? 9))
    if (!go.length || !ret.length) continue
    const min = (l: typeof go) => l.reduce((a, b) => (b.cents < a.cents ? b : a))
    const a = min(go), b = min(ret), hours = Math.min(...go.map((x) => x.slice.minutes)) / 60
    if (q.maxFlightHours && hours > q.maxFlightHours) continue
    const flight = partyCents(a.cents, q.travelers, q.children, 'economy', 2) + partyCents(b.cents, q.travelers, q.children, 'economy', 2)
    const stay = c.nightly * 0.9 * 100 * nights * roomCount, daily = (c.food + c.transit + 8) * 100 * nights * party
    const total = convert({ amount: Math.round(flight + stay + daily), currency: 'USD' }, cur, rates), w = c.climate[month]
    if (q.warm && w && w.hi < 24) continue
    const match = c.tags.filter((t) => q.interests.includes(t as Interest)), within = !q.budget?.amount || total.amount <= q.budget.amount
    const reasons: Msg[] = []
    if (match.length) reasons.push(['Good for {list}', { list: match.join(', ') }])
    if (w && w.wetDays >= 14) reasons.push(['Rainy: about {n} wet days that month', { n: w.wetDays }])
    if (a.stops === 0 || go.some((x) => x.stops === 0)) reasons.push(['Short enough for a nonstop flight'])
    const cash = (n: number) => convert({ amount: Math.round(n), currency: 'USD' }, cur, rates)
    out.push({ city: c, total, flight: cash(flight), stay: cash(stay), daily: cash(daily), hours, stops: Math.min(...go.map((x) => x.stops)), km: Math.round(distanceKm(o, c)), hi: w?.hi, lo: w?.lo, wetDays: w?.wetDays, within, reasons, score: match.length * 3 + (within ? 4 : 0) - (flight + stay + daily) / 100 / party / 900 - (w && (w.hi < 8 || w.hi > 36) ? 1.5 : 0) })
  }
  const key = { match: (x: Candidate) => -x.score, price: (x: Candidate) => x.total.amount, time: (x: Candidate) => x.hours }[q.sort ?? 'match']
  return out.sort((a, b) => Number(b.within) - Number(a.within) || key(a) - key(b))
}

// ---------------------------------------------------------------- ready-made routes
export type Route = { id: string; name: string; cityIds: string[]; days: number; interests: Interest[] }
export const ROUTES: Route[] = [
  { id: 'europe', name: 'Great capitals of Europe', cityIds: ['madrid', 'barcelona', 'paris', 'amsterdam', 'berlin'], days: 17, interests: ['culture', 'history', 'food'] },
  { id: 'italy', name: 'Italy from north to south', cityIds: ['milan', 'venice', 'florence', 'rome', 'naples'], days: 14, interests: ['food', 'history', 'romantic'] },
  { id: 'central', name: 'Central Europe by train', cityIds: ['berlin', 'prague', 'vienna', 'budapest'], days: 13, interests: ['history', 'culture', 'nightlife'] },
  { id: 'japan-korea', name: 'Japan and South Korea', cityIds: ['tokyo', 'kyoto', 'osaka', 'busan', 'seoul'], days: 17, interests: ['food', 'culture', 'urban'] },
  { id: 'southeast-asia', name: 'Southeast Asia, slowly', cityIds: ['bangkok', 'chiang-mai', 'luang-prabang', 'hanoi', 'da-nang', 'siem-reap'], days: 23, interests: ['culture', 'food', 'nature'] },
  { id: 'andes', name: 'Heart of the Andes', cityIds: ['lima', 'cusco', 'la-paz'], days: 12, interests: ['history', 'mountain', 'adventure'] },
  { id: 'southern-cone', name: 'Wine, tango and the River Plate', cityIds: ['santiago', 'mendoza', 'buenos-aires', 'montevideo'], days: 14, interests: ['food', 'mountain', 'urban'] },
  { id: 'colombia', name: 'Colombia and its Caribbean', cityIds: ['medellin', 'cartagena', 'santa-marta', 'san-andres'], days: 14, interests: ['beach', 'nature', 'culture'] },
  { id: 'alps', name: 'Lakes and peaks of the Alps', cityIds: ['zurich', 'lucerne', 'interlaken', 'geneva', 'lyon'], days: 12, interests: ['mountain', 'nature', 'food'] },
  { id: 'nordics', name: 'Nordic capitals', cityIds: ['copenhagen', 'stockholm', 'oslo'], days: 10, interests: ['urban', 'nature', 'culture'] },
  { id: 'east-coast', name: 'East Coast of the United States', cityIds: ['boston', 'new-york', 'washington'], days: 11, interests: ['urban', 'history', 'food'] },
  { id: 'iberia', name: 'Portugal and southern Spain', cityIds: ['porto', 'lisbon', 'seville', 'granada', 'valencia'], days: 14, interests: ['food', 'history', 'beach'] },
].filter((r) => r.cityIds.every((id) => cities.some((c) => c.id === id))) as Route[]

export type RouteEstimate = { total: Money; modes: Mode[]; travelMinutes: number }
/** Order of magnitude for a whole route: demonstration flights, daily costs and the recommended way between cities. */
export function estimateRoute(ids: string[], days: number, q: Pick<ExploreQuery, 'originId' | 'start' | 'travelers' | 'children'>): RouteEstimate | null {
  const home = gateway(city(q.originId)).code, party = q.travelers + q.children, nights = splitNights(ids, Math.max(ids.length, days - 1))
  const fare = (from: string, to: string, date: string) => (from === to ? 0 : Math.min(...demoSlice(from, to, date).filter((x) => x.kind !== 'self').map((x) => partyCents(x.cents, q.travelers, q.children, 'economy', 2))))
  const legs = ids.slice(1).map((id, i) => defaultLeg(ids[i], id, q.start))
  const cents = fare(home, gateway(city(ids[0])).code, q.start) + fare(gateway(city(ids.at(-1)!)).code, home, addDays(q.start, days - 1))
    + ids.reduce((s, id, i) => { const c = city(id); return s + nights[i] * 100 * (c.nightly * 0.9 * Math.ceil(party / 2) + (c.food + c.transit + 8) * party) }, 0) + legs.reduce((s, l) => s + l.price.amount * (l.perPerson ? party : 1), 0)
  return Number.isFinite(cents) ? { total: { amount: Math.round(cents), currency: 'USD' }, modes: legs.map((l) => l.mode), travelMinutes: legs.reduce((s, l) => s + l.minutes, 0) } : null
}

export const EXAMPLES: { name: string; prompt: string }[] = [
  { name: 'Japan', prompt: 'I want to travel from Bogotá to Japan for 15 days with a budget of $3,500. I want to visit Tokyo, Kyoto and Osaka, eat incredible food and experience Japanese culture.' },
  { name: 'Europe', prompt: 'From Bogotá to Madrid, Paris and Rome for 14 days with $4,000. I love history and food.' },
  { name: 'San Francisco', prompt: 'Help me plan a month in San Francisco from Bogotá with $9,000, remote work and nature.' },
  { name: 'Alps road trip', prompt: 'Road trip from Zurich through Lucerne, Interlaken, Milan and Como in 10 days with $4,500 for 2 people, mountains and food.' },
  { name: 'Southeast Asia', prompt: 'Backpacking from Bogotá to Bangkok, Chiang Mai, Hanoi, Siem Reap for 24 days with $3,200, culture and food.' },
]
