import { get, set, useAtlas, type State } from './store.ts'

const FIELDS = ['mode', 'panel', 'stopId', 'visiting', 'activeId', 'request', 'exploring', 'front', 'settings', 'connecting', 'listing', 'preview'] as const
type View = Pick<State, (typeof FIELDS)[number]>
type Entry = { view: View; prev: string | null }

const view = (s: State) => Object.fromEntries(FIELDS.map((k) => [k, s[k]])) as View
const page = (v: View) => JSON.stringify(v.mode === 'explore' ? ['explore', v.visiting ?? (v.request || v.exploring ? v.request?.intent === 'trip' ? 'draft' : 'browse' : 'start')] : [v.mode, v.activeId, (v.mode === 'plan' || (v.mode === 'travel' && v.panel === 'prepare')) && v.panel, v.mode === 'plan' && v.panel !== 'overview' && v.stopId])
/** What the traveller would call "where I am". Map, list and question are separate screens only on a phone. */
const where = (v: View) => (v.preview ? 'preview' : page(v) + JSON.stringify([v.settings, v.connecting, v.listing, innerWidth < 860 && v.front]))
/** Windows over a page. Choosing something in them takes their place, so Back skips them. */
const over = (v: View) => v.preview || v.settings || v.connecting || v.listing || v.front === 'ask'

let queued = false, restoring = false, closing = false
const entry = () => history.state as Entry | null
function record() {
  queued = false
  if (closing) return
  const now = view(get()), at = entry(), key = where(now)
  // Safari refuses more than 100 changes in 30 seconds. Then Back only misses a step
  try {
    // Closing something by its own button returns to the entry before it, so Back does not open it again
    if (at && at.prev === key && where(at.view) !== key) { closing = true; history.back() } else if (!at || where(at.view) === key || over(at.view)) history.replaceState({ view: now, prev: at?.prev ?? null } satisfies Entry, '')
    else history.pushState({ view: now, prev: where(at.view) } satisfies Entry, '')
  } catch (e) { console.warn(e) }
}
function restore(v: View) {
  const s = get(), trip = v.activeId ? s.trips[v.activeId] : undefined
  if (v.mode !== 'explore' && !trip) return set({ mode: 'explore', request: null, exploring: null, visiting: null, stopId: null, preview: false, settings: false, connecting: false, listing: false, front: 'panel' })
  const { activeId, request, exploring, stopId, ...rest } = v
  if (v.mode !== 'explore') return set({ ...rest, stopId: trip!.stops.some((x) => x.id === stopId) ? stopId : null, ...(stopId && !trip!.stops.some((x) => x.id === stopId) ? { panel: 'overview' as const } : {}), ...(activeId === s.activeId ? {} : { activeId, past: [], future: [], offers: null, proposal: null }) })
  // Going back within one search keeps what was chosen since. Every new search brings its own list of assumptions
  const same = s.request && request && JSON.stringify(s.request.assumptions) === JSON.stringify(request.assumptions)
  set({ ...rest, stopId: null, request: same ? { ...s.request!, intent: request.intent } : request, exploring: (same && s.exploring) || exploring })
}

/** The browser's Back and Forward move between screens of ATLAS instead of leaving it. */
export function startHistory() {
  record()
  useAtlas.subscribe((s, p) => {
    if (FIELDS.every((k) => s[k] === p[k])) return
    // A new page starts on its panel, not on the map or the question of the last one
    if (!restoring && s.front !== 'panel' && s.front === p.front && page(s) !== page(p)) return set({ front: 'panel' })
    if (!queued) { queued = true; queueMicrotask(record) }
  })
  addEventListener('popstate', () => {
    const at = entry()
    if (!closing && at) { restoring = true; restore(at.view); restoring = false }
    closing = false
    record()
  })
}
