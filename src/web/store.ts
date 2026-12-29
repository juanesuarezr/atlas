import { z } from 'zod'
import { create } from 'zustand'
import { diffTrips, execute, fixAll, interpretEdit, LAYERS, UiAction, type AppMode, type CommandName, type LayerId } from '../domain/commands.ts'
import type { LngLat } from '../domain/geo.ts'
import { migrate } from '../domain/export.ts'
import { mergeById } from '../domain/merge.ts'
import { createTrip, editIdeas, likelyPlace, parseRequest, plain, ROUTES, type Constraints, type ExploreQuery } from '../domain/planner.ts'
import { demoFlights, invented } from '../domain/providers.ts'
import { fromLink, toLink } from '../domain/share.ts'
import { localize, renamed } from './names.ts'
import { conflicts, flightSearchFor, LockedError, PlanError, removeItem, stopSchedule, uid } from '../domain/trip.ts'
import { convert, currencyOf, rounded, usd } from '../domain/money.ts'
import { Trip, type Choice, type FlightOffer, type Msg, type Rates, type Source, type StayOffer } from '../domain/types.ts'
import type { OwnAI } from './own.ts'
import { adopt, bundledRates, cities, city } from '../domain/world.ts'
import type { AgentEvent } from '../server/agent.ts'
import type { FoundPlace } from '../server/anywhere.ts'
import type { ProviderReport } from '../server/registry.ts'
import type { aiStatus } from '../server/model.ts'
import type { ProviderInfo } from '../server/registry.ts'
import type { LogEntry } from '../server/net.ts'
import { country, date, setLang, t, type Lang } from './i18n.ts'
import { addDays } from '../domain/time.ts'

export type Version = { at: string; label: string; trip: Trip }
export type Panel = 'overview' | 'flights' | 'stay' | 'day' | 'prepare' | 'road'
export type ChatLine = { id: string; role: 'user' | 'assistant'; text: string; tools: { name: string; ok: boolean; error?: string }[] }
export type Status = { version: string; public: boolean; ai: ReturnType<typeof aiStatus>; providers: ProviderInfo[]; requests: LogEntry[]; cache: { entries: number; pending: number } }
export type Offers = { key: string; loading: boolean; offers: FlightOffer[]; reports: ProviderReport[]; at: string }

const KEY = 'atlas.v1'
const Saved = z.object({ trips: z.array(z.unknown()), versions: z.record(z.string(), z.array(z.object({ at: z.string(), label: z.string(), trip: z.unknown() }))).default({}), activeId: z.string().nullable(), lang: z.enum(['en', 'es']).default('en'), quality: z.enum(['high', 'low']).default('high'), currency: z.string().regex(/^[A-Z]{3}$/).optional(), layers: z.record(z.string(), z.boolean()).default({}) })
const defaultLayers: Record<LayerId, boolean> = { airports: true, attractions: true, stays: true, restaurants: false, terrain: true, buildings: true, transit: true, night: true, alternatives: true, graticule: false, rain: false, ferries: false, cycling: false }

// Where the traveller probably is: the clock knows better than the language, and neither needs a permission or a network call
const near = cities.find((c) => c.tz === Intl.DateTimeFormat().resolvedOptions().timeZone)
export const HOME = near?.id ?? 'bogota'
const localCurrency = currencyOf(near?.cc ?? new Intl.Locale(navigator.language).region)

/** Reads saved trips one by one and counts what cannot be read, which is set aside and never deleted. */
function read(raw: string | null) {
  const out = { trips: {} as Record<string, Trip>, versions: {} as Record<string, Version[]>, activeId: null as string | null, lang: (navigator.language.startsWith('es') ? 'es' : 'en') as Lang, quality: 'high' as 'high' | 'low', currency: localCurrency, layers: defaultLayers, damaged: 0 }
  if (!raw) return out
  try {
    const s = Saved.parse(JSON.parse(raw))
    for (const x of s.trips) { const t = Trip.safeParse(migrate(x)); if (t.success) out.trips[t.data.id] = t.data; else out.damaged++ }
    for (const [id, list] of Object.entries(s.versions)) if (out.trips[id]) out.versions[id] = list.flatMap((v) => { const t = Trip.safeParse(migrate(v.trip)); return t.success ? [{ ...v, trip: t.data }] : [] })
    out.activeId = s.activeId && out.trips[s.activeId] ? s.activeId : (Object.keys(out.trips)[0] ?? null)
    out.lang = s.lang; out.quality = s.quality; out.currency = s.currency ?? localCurrency
    out.layers = Object.fromEntries(LAYERS.map((l) => [l, s.layers[l] ?? defaultLayers[l]])) as Record<LayerId, boolean>
  } catch { out.damaged++ }
  return out
}
const setAside = (raw: string) => localStorage.setItem(`${KEY}.damaged.${Date.now()}`, raw)
/** What this browser had saved the last time this tab looked or wrote. */
let seen = localStorage.getItem(KEY)
const boot = read(seen)
if (boot.damaged) setAside(seen!)
setLang(boot.lang)

export type LiveRoad = { minutes: number; km: number; path: LngLat[]; hasToll: boolean; hasFerry: boolean; elevation?: [number, number][]; source: Source }
export type State = {
  trips: Record<string, Trip>; versions: Record<string, Version[]>; activeId: string | null; past: Trip[]; future: Trip[]
  mode: AppMode; panel: Panel; stopId: string | null; kept: string | null; day: number; focusPlace: string | null; highlight: string | null
  request: Constraints | null; exploring: ExploreQuery | null; hovered: string | null; visiting: string | null; currency: string; /** Above zero once the attractions and restaurants are loaded, below when they could not be. */ named: number; /** Counts the globes drawn, because the first one arrives after the page. */ globe: number
  rates: Rates; status: Status | null; offline: boolean; offers: Offers | null; hotels: { stopId: string; list: StayOffer[] } | null
  proposal: { trip: Trip; changes: Msg[]; isNew: boolean; shared?: boolean; unread?: string[] } | null; chat: ChatLine[]; thinking: boolean; /** The visitor's own AI, for as long as this tab is open. */ own: OwnAI | null
  lang: Lang; quality: 'high' | 'low'; layers: Record<LayerId, boolean>; preview: boolean; settings: boolean; connecting: boolean; listing: boolean; roads: Record<string, LiveRoad>; tracks: Record<string, LngLat[]>; undocked: boolean; front: 'panel' | 'map' | 'ask'; notice: { text: string; undo?: boolean; bad?: boolean; connect?: boolean } | null; saveError: boolean; savedAt: string | null
}
export const useAtlas = create<State>(() => ({
  trips: boot.trips, versions: boot.versions, activeId: boot.activeId, past: [], future: [],
  mode: boot.activeId ? 'plan' : 'explore', panel: 'overview', stopId: null, day: 0, focusPlace: null, highlight: null,
  kept: null, request: null, exploring: null, hovered: null, visiting: null, currency: boot.currency, named: 0, globe: 0, rates: bundledRates, status: null, offline: false, offers: null, hotels: null, proposal: null, chat: [], thinking: false, own: null,
  lang: boot.lang, quality: boot.quality, layers: boot.layers, preview: false, settings: false, connecting: false, listing: false, roads: {}, tracks: {}, undocked: false, front: 'panel', saveError: false, savedAt: null,
  notice: boot.damaged ? { text: 'Some saved data could not be read. A copy was kept in this browser.', bad: true } : null,
}))
export const get = useAtlas.getState
export const set = useAtlas.setState
export const useTrip = () => useAtlas((s) => (s.activeId ? (s.trips[s.activeId] ?? null) : null))
const active = () => { const s = get(); return s.activeId ? (s.trips[s.activeId] ?? null) : null }
export const say = (text: string, extra: { undo?: boolean; bad?: boolean; connect?: boolean } = {}) => set({ notice: { text, ...extra } })

// ---------------------------------------------------------------- saving
const written = (s: State) => JSON.stringify({ trips: Object.values(s.trips), versions: s.versions, activeId: s.activeId, lang: s.lang, quality: s.quality, currency: s.currency, layers: s.layers })
/** Brings in what another tab saved. Nothing it did is lost, and nothing changed here is either. */
let absorbing = false
function absorb(raw: string | null) {
  if (raw === seen || !raw) return
  const s = get(), was = read(seen), theirs = read(raw), mine = read(written(s))
  if (theirs.damaged) setAside(raw)
  // When something there cannot be read, a missing trip does not count as deleted
  const { merged, lost } = mergeById(theirs.damaged ? {} : was.trips, mine.trips, theirs.trips)
  const trips = Object.fromEntries(Object.entries(merged).map(([id, t]) => [id, t === mine.trips[id] ? s.trips[id] : t])), versions: State['versions'] = {}
  for (const id of Object.keys(trips)) {
    const all = [...(lost[id] ? [{ at: new Date().toISOString(), label: 'From another tab', trip: lost[id] }] : []), ...(s.versions[id] ?? []), ...(theirs.versions[id] ?? [])]
    const list = [...new Map(all.map((v) => [v.at + v.label, v])).values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15)
    if (list.length) versions[id] = list
  }
  seen = raw
  absorbing = true
  const gone = !!s.activeId && !trips[s.activeId]
  const pref = <K extends 'currency' | 'quality' | 'layers' | 'lang'>(k: K) => (JSON.stringify(mine[k]) === JSON.stringify(was[k]) ? theirs[k] : s[k])
  set({ trips, versions, currency: pref('currency'), quality: pref('quality'), layers: pref('layers'), ...(s.activeId && trips[s.activeId] !== s.trips[s.activeId] ? { past: [], future: [], proposal: null } : {}), ...(gone ? { activeId: null, stopId: null, preview: false, mode: 'explore' as const, notice: { text: 'This trip was deleted in another tab.' } } : {}) })
  if (pref('lang') !== s.lang) void speak(pref('lang'))
  absorbing = false
}
function persist() {
  try {
    absorb(localStorage.getItem(KEY))
    const text = written(get())
    localStorage.setItem(KEY, text)
    seen = text
    set({ saveError: false, savedAt: new Date().toISOString() })
  } catch { set({ saveError: true }) }
}
let timer: ReturnType<typeof setTimeout> | undefined
useAtlas.subscribe((s, p) => { if (!absorbing && (s.trips !== p.trips || s.versions !== p.versions || s.activeId !== p.activeId || s.lang !== p.lang || s.quality !== p.quality || s.currency !== p.currency || s.layers !== p.layers)) { clearTimeout(timer); timer = setTimeout(persist, 250) } })
addEventListener('storage', (e) => { if (e.key === KEY) absorb(e.newValue) })
addEventListener('pagehide', () => { clearTimeout(timer); persist() })

// ---------------------------------------------------------------- trips
export function commit(trip: Trip) {
  const s = get(), before = s.trips[trip.id]
  set({ trips: { ...s.trips, [trip.id]: trip }, past: before ? [...s.past, before].slice(-60) : [], future: [], activeId: trip.id })
}
export function open(id: string) { if (get().trips[id]) set({ activeId: id, past: [], future: [], stopId: null, day: 0, panel: 'overview', offers: null, proposal: null, request: null, exploring: null, visiting: null }) }
export function add(trip: Trip) { commit(trip); open(trip.id) }
export function undo() { const s = get(), t = active(), p = s.past.at(-1); if (t && p) set({ trips: { ...s.trips, [t.id]: p }, past: s.past.slice(0, -1), future: [t, ...s.future] }) }
export function redo() { const s = get(), t = active(), n = s.future[0]; if (t && n) set({ trips: { ...s.trips, [t.id]: n }, past: [...s.past, t], future: s.future.slice(1) }) }
export function saveVersion(label: string) { const t = active(), s = get(); if (t) set({ versions: { ...s.versions, [t.id]: [{ at: new Date().toISOString(), label, trip: t }, ...(s.versions[t.id] ?? [])].slice(0, 15) } }) }
export function duplicate(t: Trip, name: string): Trip { const copy = { ...t, id: uid('trip'), name, updatedAt: new Date().toISOString() }; set((s) => ({ trips: { ...s.trips, [copy.id]: copy } })); return copy }
export function remove(id: string) {
  const s = get(), gone = s.trips[id], trips = { ...s.trips }, versions = { ...s.versions }
  delete trips[id]; delete versions[id]
  if (gone) set({ trips, versions, activeId: s.activeId === id ? (Object.values(trips).find((t) => t.groupId === gone.groupId)?.id ?? Object.keys(trips)[0] ?? null) : s.activeId, past: [], future: [], mode: Object.keys(trips).length ? s.mode : 'explore' })
}

const readable = (e: unknown) => (e instanceof PlanError || e instanceof LockedError ? e.message : null)
/** Runs a registered command for the traveller. Every button that changes a trip comes through here. */
/** Every suggested fix as one step, so one undo takes it all back. */
export function resolve(): string {
  const s = get(), trip = active()
  if (!trip) return ''
  const next = fixAll({ trip, saved: [], rates: s.rates, actor: 'user', offers: s.offers?.offers }, s.kept ?? undefined), rest = conflicts(next).filter((c) => c.severity !== 'info'), left = rest.filter((c) => c.itemId).length
  if (next !== trip) commit(next)
  say(left ? t('{n} did not fit. Remove them or give that city another night.', { n: left }) : 'All set', { undo: next !== trip })
  return rest.map((c) => c.id).join()
}
export function dropItems(ids: string[]) { const trip = active(); if (trip) { commit(ids.reduce((x, id) => (x.items.some((i) => i.id === id && !i.locked) ? removeItem(x, id) : x), trip)); say('Removed', { undo: true }) } }
export function run(name: CommandName, args: Record<string, unknown> = {}): unknown {
  const s = get(), trip = active()
  try {
    const r = execute(name, args, { trip, saved: Object.values(s.trips), rates: s.rates, actor: 'user', offers: s.offers?.offers })
    if (r.trip) commit(r.trip)
    // A real price for other dates is worth nothing, but its disappearance is never silent
    if (trip?.flight && !invented(trip.flight) && r.trip && invented(r.trip.flight)) say('The price of your flight was for the trip as it was, so it is an estimate again.', { undo: true })
    if (r.ui) perform(r.ui)
    return r.result
  } catch (e) {
    const text = readable(e)
    if (!text) { console.error(e); say('Something went wrong and nothing was changed.', { bad: true }) } else say(text, { bad: true })
    return undefined
  }
}
export function patch(change: Partial<Trip>) { const t = active(); if (!t) return; const r = Trip.safeParse({ ...t, ...change, updatedAt: new Date().toISOString() }); if (r.success) commit(r.data); else say('That value is not valid.', { bad: true }) }

export async function speak(lang: Lang) { setLang(lang); set({ lang }); await localize(lang); set((s) => ({ named: Math.max(0, s.named) + 1 })) }
/** Settles when the attractions and restaurants are here, with their names in this language. */
export const named = speak(boot.lang)
named.catch(() => set({ named: -1 }))

// ---------------------------------------------------------------- marketplace
export function defaultRequest(): Constraints {
  const s = get(), t = active()
  if (t) return { intent: 'explore', originId: t.originId, cityIds: [], start: t.start, days: t.days, travelers: t.travelers.filter((x) => x.type === 'adult').length || 1, children: t.travelers.filter((x) => x.type === 'child').length, budget: t.budget, strict: false, interests: t.interests, road: false, stepFree: t.stepFree, excluded: [], unread: [], assumptions: [], questions: [], unsupported: [] }
  let budget = usd(2000)
  try { budget = rounded(convert(budget, s.currency, s.rates)) } catch { /* no rate for this currency: dollars stay dollars */ }
  return { intent: 'explore', originId: HOME, cityIds: [], start: addDays(new Date().toISOString().slice(0, 10), 75), days: 10, travelers: 1, children: 0, budget, strict: false, interests: [], road: false, stepFree: false, excluded: [], unread: [], assumptions: [], questions: [], unsupported: [] }
}
/** Opens Explore with what the traveller had there, or a fresh search. */
export function browse() { const s = get(), c = s.request ?? defaultRequest(); set({ mode: 'explore', visiting: null, stopId: null, request: c, ...(c.intent === 'explore' && !s.exploring ? { exploring: exploreFrom(c) } : {}) }) }
/** Opens the page of a city. */
export const visit = (id: string) => set((s) => ({ mode: 'explore', front: 'panel', visiting: id, hovered: id, focusPlace: null, stopId: null, request: s.request ?? defaultRequest() }))
export const editDraft = (p: Partial<Constraints>) => set((s) => ({ request: { ...(s.request ?? defaultRequest()), ...p } }))
export const inTrip = (trip: Trip | null, cityId: string) => trip?.stops.find((x) => x.cityId === cityId)
/** Adds something from the marketplace to the open trip when it visits that city, or to the route being put together. */
export function choose(p: Choice) {
  const trip = active(), draft = get().request?.cityIds ?? [], stop = inTrip(trip, p.cityId)
  if (trip && stop && !draft.includes(p.cityId)) {
    const r = p.placeId ? run('addActivity', { placeId: p.placeId }) : run('addChoice', p)
    if (r) { const { day, start } = r as { day: number; start: string }; say(t('{x} is in your trip: {d}, {time}', { x: p.title, d: date(addDays(stopSchedule(trip).find((s) => s.stop.id === stop.id)!.arrive, day)), time: start })) }
    return
  }
  const picks = get().request?.picks ?? [], had = picks.some((x) => x.title === p.title && x.cityId === p.cityId)
  editDraft({ cityIds: [...new Set([...draft, p.cityId])].slice(0, 9), picks: had ? picks.filter((x) => x.title !== p.title || x.cityId !== p.cityId) : [...picks, p].slice(0, 60) })
}

// ---------------------------------------------------------------- interface actions (validated, used by the agent and the panels)
type Performer = (a: UiAction) => void
let performer: Performer = () => {}
export const onPerform = (f: Performer) => { performer = f }
export function perform(action: unknown) {
  const a = UiAction.safeParse(action)
  if (!a.success) return
  if (a.data.type === 'openView') { const { panel, stopId } = a.data, mode = panel === 'prepare' ? 'travel' : a.data.mode; set({ mode, ...(panel ? { panel, focusPlace: null, stopId: stopId ?? null } : {}) }) }
  else if (a.data.type === 'selectMapLayer') { const { layer, visible } = a.data; set((s) => ({ layers: { ...s.layers, [layer]: visible } })) }
  else if (a.data.type === 'highlightRoute') set({ highlight: a.data.target })
  performer(a.data)
}

// ---------------------------------------------------------------- API
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let r: Response
  try { r = await fetch(`/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal }) } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    set({ offline: true }); throw new Error('ATLAS is not answering. Check your connection and try again.', { cause: e })
  }
  const json = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => null) : null
  if (!r.ok || !json) { if (!json) set({ offline: true }); throw new Error(json?.message ?? (json ? `Request failed (${json.error})` : 'ATLAS is not answering. Check your connection and try again.')) }
  set({ offline: false })
  return json as T
}
export const refreshStatus = () => api<Status>('status').then((status) => set({ status })).catch(() => {})
export const refreshRates = () => api<Rates>('rates').then((rates) => set({ rates })).catch(() => {})

let searching: AbortController | undefined
/** One search per route, dates, party and cabin. Filters and sorting never trigger another one. */
export async function searchOffers(force = false) {
  const t = active(), q = t && flightSearchFor(t)
  if (!q) return
  const key = JSON.stringify(q)
  if (!force && get().offers?.key === key) return
  searching?.abort(); searching = new AbortController()
  set({ offers: { key, loading: true, offers: [], reports: [], at: '' } })
  try {
    const r = await api<{ offers: FlightOffer[]; reports: ProviderReport[] }>('flights', q, searching.signal)
    if (get().offers?.key === key) set({ offers: { key, loading: false, ...r, at: new Date().toISOString() } })
  } catch (e) {
    if ((e as Error).name === 'AbortError') return
    const offers = demoFlights(q)
    set({ offers: { key, loading: false, offers, reports: [{ provider: 'ATLAS service', ok: false, offers: 0, ms: 0, error: 'unavailable' }, { provider: 'ATLAS estimates', ok: true, offers: offers.length, ms: 0 }], at: new Date().toISOString() } })
  }
}

// ---------------------------------------------------------------- asking in words
const line = (role: ChatLine['role'], text: string): ChatLine => ({ id: uid('m'), role, text, tools: [] })
export const exploreFrom = (c: Constraints): ExploreQuery => ({ originId: c.originId, start: c.start, days: c.days, travelers: c.travelers, children: c.children, budget: c.budget, interests: c.interests, region: c.region, maxFlightHours: c.maxFlightHours, maxStops: c.maxStops, excluded: c.excluded, sort: 'match' })

/** Who answers, when it is an AI. */
export const aiName = (s: State) => s.own?.label ?? (s.status?.ai.ready ? s.status.ai.label! : null)
export async function ask(text: string, hint: { warm?: boolean; cheapest?: boolean } = {}) {
  const s = get()
  return s.own || (s.status?.ai.ready && !s.offline) ? askAgent(text) : askPlanner(text, hint)
}
type At = { lat: number; lon: number }
const ferry = async (a: At, b: At) => (await api<{ legs: LiveRoad[] }>('route', { points: [a, b].map(({ lat, lon }) => ({ lat, lon })), mode: 'auto' })).legs.some((l) => l.hasFerry)
const search = (word: string, language: string) => api<{ places: FoundPlace[] }>(`places?q=${encodeURIComponent(word)}&language=${language}`).then((r) => r.places)
/** Makes a place from a search one ATLAS can plan. Says so and gives null when it cannot. */
export async function keep(p: FoundPlace): Promise<string | null> {
  try { return await adopt(p, (to) => ferry(p, to)) } catch (e) { say((e as Error).message, { bad: true }); return null }
}
/** Looks for the words the reader could not place among the cities of the world. Only those words leave the browser. */
async function locate(text: string): Promise<{ added: Msg[]; country?: string }> {
  const s = get(), unread = parseRequest(text, new Date(), HOME, s.currency).unread, added: Msg[] = []
  let whole: string | undefined
  if (s.offline || !unread.length) return { added }
  const look = async (word: string) => { const places = await search(word, s.lang); return likelyPlace(word, places, text) }
  set({ thinking: true })
  try {
    for (const phrase of unread.filter((x) => x.length > 2 && x.length <= 60 && !/\d/.test(x)).slice(0, 4)) {
      const parts = phrase.split(/\s+/).filter((x) => /^\p{Lu}/u.test(x))
      let hits = [await look(phrase)]
      if (!hits[0] && parts.length > 1) hits = await Promise.all(parts.slice(0, 3).map(look))
      for (const p of hits) {
        if (p?.kind === 'country') whole = p.name
        else if (p) { const id = await keep(p), c = id ? city(id) : null; if (c) added.push(c.like ? ['{x} is the one in {c}. Its costs are borrowed from {y}', { x: c.name, c: country(c.cc), y: city(c.like).name }] : ['{x} is the one in {c}', { x: c.name, c: country(c.cc) }]) }
      }
    }
  } catch { /* without the search the words are reported as not used, as always */ } finally { set({ thinking: false }) }
  return { added, country: whole }
}
/** No model: the deterministic reader handles new trips, exploration and simple edits. */
async function askPlanner(text: string, hint: { warm?: boolean; cheapest?: boolean } = {}) {
  if (active()) await named
  const { added, country: whole } = await locate(text), s = get(), trip = active()
  const read = trip && !whole && interpretEdit(text, { trip, saved: [], rates: s.rates, actor: 'user' }, s.currency)
  if (read) {
    let next = trip, optimize = false
    try { for (const e of read.edits) { if (e.command === 'optimizeItinerary') { optimize = true; continue } next = execute(e.command, e.args, { trip: next, saved: [], rates: s.rates, actor: 'agent' }).trip ?? next } } catch (e) { say(readable(e) ?? 'Something went wrong and nothing was changed.', { bad: true }); return }
    if (next !== trip) set({ proposal: { trip: next, changes: [...diffTrips(trip, next, s.rates), ...added], isNew: false, unread: read.unread }, mode: s.mode === 'explore' ? 'plan' : s.mode })
    else if (read.unread.length) say(t('Not used from your text: {x}', { x: read.unread.join(', ') }), { bad: true })
    if (optimize) set({ mode: 'compare' })
    return
  }
  const c = parseRequest(text, new Date(), trip?.originId ?? HOME, s.currency)
  c.assumptions.push(...added)
  if (whole) { c.unread = c.unread.filter((x) => plain(x) !== plain(whole)); c.questions.push(['ATLAS has no route ready for {x}. Which cities there do you want to visit?', { x: whole }]) }
  // With a trip open, only a clear new request may leave it
  const fresh = !!whole || (c.intent === 'explore' ? /destin|where|d[oó]nde|find|busca|encuentra|warm|c[aá]lid|beach|playa/i.test(text) : c.cityIds.some((id) => !trip?.stops.some((x) => x.cityId === id)) || !c.assumptions.some(([m]) => m === '{n} days long'))
  if (trip && !fresh && c.unread.length) return say(t('Not understood: {x}. Nothing changed. If it is a place, look for it in Add a destination.', { x: c.unread.join(', ') }), { bad: true, connect: true })
  if (trip && !fresh) return say(t('That was not understood, so nothing changed. Try: {x}.', { x: editIdeas(trip).map((m) => t(...m)).join(', ') }), { bad: true, connect: true })
  if (c.intent === 'explore') set({ mode: 'explore', visiting: null, request: c, exploring: { ...exploreFrom(c), warm: hint.warm ?? /warm|c[aá]lid|caliente|sunny|sol\b/i.test(text), sort: /cheap|barat/i.test(text) ? 'price' : 'match' } })
  else set({ mode: 'explore', visiting: null, request: c, exploring: null })
}
function tripName(cityIds: string[], days: number) {
  const places = [...new Set(cityIds.map((x) => country(city(x).cc)))], ends = [cityIds[0], cityIds.at(-1)!].map((x) => city(x).name)
  return t('{x}, {n} days', { x: places.length > 3 ? ends.join(' → ') : new Intl.ListFormat(get().lang).format(places), n: days }).slice(0, 120)
}
export function build(c: Constraints) {
  try { add({ ...createTrip(c, get().rates), name: tripName(c.cityIds, c.days) }); set({ mode: 'plan', request: null, exploring: null, visiting: null }); saveVersion('First draft') } catch (e) { say(readable(e) ?? (e instanceof RangeError ? 'There are fewer nights than destinations. Add days or remove a city.' : 'This trip could not be built.'), { bad: true }); if (!readable(e) && !(e instanceof RangeError)) console.error(e) }
}

let talking: AbortController | undefined
export const stopAgent = () => talking?.abort()
async function askAgent(text: string) {
  const s = get(), trip = active(), answer = line('assistant', '')
  const history = s.chat.filter((m) => m.text).slice(-10).map(({ role, text }) => ({ role, text: text.slice(0, 4000) }))
  set({ chat: [...s.chat, line('user', text), answer], thinking: true, proposal: null })
  const update = (f: (l: ChatLine) => ChatLine) => set((x) => ({ chat: x.chat.map((l) => (l.id === answer.id ? f(l) : l)) }))
  talking = new AbortController()
  const hear = (e: AgentEvent) => {
    if (e.type === 'tool') update((x) => ({ ...x, tools: [...x.tools, { name: e.name, ok: e.ok, error: e.error }] }))
    else if (e.type === 'text') update((x) => ({ ...x, text: e.text }))
    else if (e.type === 'error') update((x) => ({ ...x, text: x.text || e.message }))
    else if (e.type === 'ui') perform(e.action)
    else { const p = Trip.safeParse(e.trip); if (p.success) { const next = e.isNew ? { ...renamed(p.data), name: tripName(p.data.stops.map((x) => x.cityId), p.data.days) } : renamed(p.data); set({ proposal: { trip: next, changes: trip && !e.isNew ? diffTrips(trip, next, s.rates) : [], isNew: e.isNew } }) } }
  }
  const question = { message: text, history, trip, saved: trip ? Object.values(s.trips).filter((t) => t.groupId === trip.groupId && t.id !== trip.id).slice(0, 5) : [], view: s.mode, language: s.lang }
  try {
    if (s.own) { await named; return await s.own.talk({ ...question, rates: s.rates }, hear, { places: (n) => search(n, 'en'), ferry }, talking.signal) }
    const r = await fetch('/api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: talking.signal, body: JSON.stringify(question) })
    // A public site has a daily limit. The question is still answered, by the planner that costs nothing
    if (r.status === 429 || r.status === 413) { update((x) => ({ ...x, text: 'The AI reached its limit for now, so the simple planner answered.' })); return askPlanner(text) }
    if (!r.ok || !r.body) throw new Error('refused')
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
    for (let rest = ''; ;) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (rest + value).split('\n'); rest = lines.pop()!
      for (const l of lines) hear(JSON.parse(l) as AgentEvent)
    }
  } catch (e) { update((x) => ({ ...x, text: (e as Error).name === 'AbortError' ? 'Stopped. Your trip was not changed.' : 'The AI agent could not be reached. Your trip was not changed.' })) } finally { set({ thinking: false }) }
}
/** Tries a change on top of what is already being considered. The saved trip stays as it is until someone applies it. */
export function consider(command: CommandName, args: Record<string, unknown>) {
  const s = get(), trip = active(), base = s.proposal && !s.proposal.isNew ? s.proposal.trip : trip
  if (!trip || !base) return
  try { const next = execute(command, args, { trip: base, saved: [], rates: s.rates, actor: 'user' }).trip; if (next) set({ proposal: { trip: next, changes: diffTrips(trip, next, s.rates), isNew: false } }) } catch (e) { say(readable(e) ?? 'Something went wrong and nothing was changed.', { bad: true }) }
}
/** Puts what is being considered beside the open trip, to compare them. */
export function keepScenario() {
  const s = get(), trip = active(), p = s.proposal
  if (!trip || !p) return
  const group = Object.values(s.trips).filter((x) => x.groupId === trip.groupId)
  if (group.length > 4) return say('Five scenarios are the most that fit. Delete one first.', { bad: true })
  duplicate(p.trip, `${trip.name.replace(/ · [^·]*$/, '')} · ${t('option')} ${group.length + 1}`)
  set({ proposal: null, mode: 'compare', front: 'panel' })
}
/** The only path from a proposal to the saved trip, and only a person can take it. */
export function approve() {
  const s = get(), p = s.proposal
  if (!p) return
  if (p.isNew || !s.trips[p.trip.id]) add(p.trip); else { saveVersion('Before proposal'); commit(p.trip) }
  set({ proposal: null, front: 'panel', mode: s.mode === 'explore' ? 'plan' : s.mode, request: null, exploring: null })
}

// ---------------------------------------------------------------- sharing by link
export async function share(trip: Trip) {
  try {
    const url = `${location.origin}/#trip=${await toLink(trip)}`
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: trip.name, url })
    await navigator.clipboard.writeText(url)
    say('Link copied. It carries the dates, places, flights, stays and budget, without names, notes or expenses.')
  } catch (e) { const { name, message } = e as Error; if (name !== 'AbortError') say(name === 'Error' ? message : 'The link could not be copied. Export the trip as a file instead.', { bad: true }) }
}
/** A trip that arrives in the address is only a proposal: it is saved when the person accepts it. */
export async function receive() {
  // The public page of a ready route opens it here
  const route = ROUTES.find((r) => r.id === new URLSearchParams(location.search).get('route'))
  if (route) { history.replaceState(history.state, '', location.pathname); const c = defaultRequest(); return set({ mode: 'explore', visiting: null, exploring: null, stopId: null, request: { ...c, intent: 'trip', budget: null, cityIds: route.cityIds.filter((id) => id !== c.originId), days: route.days, interests: route.interests } }) }
  const text = location.hash.match(/^#trip=(.*)$/s)?.[1]
  if (text === undefined) return
  history.replaceState(history.state, '', location.pathname + location.search)
  try { await named; const trip = renamed(await fromLink(text)); set({ mode: 'explore', request: null, exploring: null, visiting: null, stopId: null, proposal: { trip, changes: [], isNew: true, shared: true } }) } catch (e) { say((e as Error).message, { bad: true }) }
}
