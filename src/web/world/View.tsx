import { useEffect, useMemo, useRef, useState } from 'react'
import { gateway, airports, mainAirports, city, findCity, groundLeg, placeById, places, restaurantById, restaurants } from '../../domain/world.ts'
import { greatCircle, type LngLat } from '../../domain/geo.ts'
import { explore } from '../../domain/planner.ts'
import { hasPlace } from '../../domain/providers.ts'
import { dayItems } from '../../domain/trip.ts'
import type { FlightOffer, Trip } from '../../domain/types.ts'
import { t } from '../i18n.ts'
import { onPerform, set, useAtlas, visit, useTrip, type LiveRoad } from '../store.ts'
import { useMoney } from '../ui.tsx'
import type { Arc } from './arcs.ts'
import type { Feature, LayerState, Scene, World } from './engine.ts'
import { COLORS } from './style.ts'

const hasWebGL2 = () => { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }
/** The map library is a third of the page, so it comes after the part people read and type in. */
export const engine = import('./engine.ts')
engine.catch(() => {})
let world: World | null = null
export const theWorld = () => world
const listeners = new Set<(s: LayerState) => void>()
let layerState: LayerState = {}
export function useLayers() {
  const [s, f] = useState(layerState)
  useEffect(() => { listeners.add(f); f(layerState); return () => { listeners.delete(f) } }, [])
  return s
}

const SUN: [number, number, number] = [1, 0.7, 0.33], SEA: [number, number, number] = [0.42, 0.76, 0.87]
export const SCENARIO: { hex: string; rgb: [number, number, number] }[] = [{ hex: '#ffb454', rgb: SUN }, { hex: '#6cc3dd', rgb: SEA }, { hex: '#94c78e', rgb: [0.58, 0.78, 0.56] }, { hex: '#ff8f73', rgb: [1, 0.56, 0.45] }, { hex: '#e9e4d3', rgb: [0.91, 0.89, 0.83] }]
/** The real hotels the Stays panel is showing, or the one already chosen. An estimate has no place on the map. */
const staysOf = (st: Trip['stops'][number]) => { const h = useAtlas.getState().hotels; return h?.stopId === st.id ? h.list : hasPlace(st.stay) ? [st.stay] : [] }
export const trackKey = (a: string, b: string, mode: string) => `${a}>${b}:${mode}`
export const roadKey = (a: string, b: string) => `${a}>${b}`

export function flightArcs(o: FlightOffer, prefix: string, color: [number, number, number], width: number, alpha: number, flow: boolean): Arc[] {
  return o.slices.flatMap((s, i) => s.segments.flatMap((g, k) => (airports[g.from] && airports[g.to] ? [{ id: `${prefix}-${i}-${k}-${g.from}${g.to}`, from: airports[g.from], to: airports[g.to], color, width, alpha, flow, label: `${g.from} → ${g.to}` }] : [])))
}
export function legPath(trip: Trip, i: number, roads: Record<string, LiveRoad>, tracks: Record<string, LngLat[]> = {}): { path: LngLat[]; schematic: boolean } {
  const a = trip.stops[i].cityId, b = trip.stops[i + 1].cityId, m = trip.legs[i].mode
  const p = tracks[trackKey(a, b, m)] ? tracks[trackKey(a, b, m)] : m === 'train' ? groundLeg('rail', a, b)?.path : m === 'flight' ? undefined : (roads[roadKey(a, b)]?.path ?? groundLeg('road', a, b)?.path)
  return p ? { path: p, schematic: false } : { path: greatCircle(city(a), city(b), 40), schematic: true }
}
function tripScene(trip: Trip, color: (typeof SCENARIO)[number], strong: boolean, roads: Record<string, LiveRoad>, highlight: string | null, tracks: Record<string, LngLat[]>): Pick<Scene, 'arcs' | 'ground'> {
  const arcs = trip.flight ? flightArcs(trip.flight, trip.id, color.rgb, highlight === 'flight' ? 4.5 : strong ? 3 : 1.8, strong ? 1 : 0.55, strong) : []
  const ground: Scene['ground'] = []
  trip.legs.forEach((l, i) => {
    if (l.mode === 'flight') arcs.push({ id: `${trip.id}-leg${i}`, from: city(trip.stops[i].cityId), to: city(trip.stops[i + 1].cityId), color: color.rgb, width: strong ? 2.6 : 1.8, alpha: strong ? 0.9 : 0.5, flow: strong, label: `${city(trip.stops[i].cityId).name} → ${city(trip.stops[i + 1].cityId).name}` })
    else ground.push({ id: `leg-${i}`, color: highlight === `leg-${i}` ? '#ffffff' : color.hex, alpha: strong ? 1 : 0.6, ...legPath(trip, i, roads, tracks) })
  })
  return { arcs, ground }
}
const at = (p: { lat: number; lon: number }): LngLat => [p.lon, p.lat]
export const tripPoints = (trip: Trip): LngLat[] => [...(trip.flight ? [at(city(trip.originId))] : []), ...trip.stops.map((s) => at(city(s.cityId)))]

export function WorldView() {
  const box = useRef<HTMLDivElement>(null)
  const s = useAtlas(), trip = useTrip(), { show, about } = useMoney()
  const [supported] = useState(hasWebGL2)
  const [hover, setHover] = useState<{ x: number; y: number; arc: Arc } | null>(null)
  const quality = s.quality

  useEffect(() => {
    if (!supported || !box.current) return
    let off = () => {}, gone = false
    engine.then(({ World }) => { if (!gone && box.current) off = start(new World(box.current, quality)) }).catch((e) => console.warn('3D view unavailable', e))
    return () => { gone = true; off() }
  }, [supported, quality])
  const start = (w: World) => {
    world = w
    if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { atlasWorld: World }).atlasWorld = w
    w.onHover = setHover
    w.onLayers = (x) => { layerState = x; listeners.forEach((f) => f(x)) }
    w.onPick = ({ kind, id }) => {
      const st = useAtlas.getState(), open = st.activeId ? st.trips[st.activeId] : null
      if (st.mode !== 'explore' && kind !== 'city') set({ front: 'panel' })
      if (kind === 'city') {
        if (st.mode === 'explore') return visit(id)
        const stop = open?.stops.find((x) => x.cityId === id), c = findCity(id)
        if (stop) set({ stopId: stop.id, mode: 'plan', panel: 'day', day: 0 }); else set({ hovered: id })
        if (c) w.go({ center: at(c), zoom: stop ? 11.4 : 6, pitch: 40 })
      } else if (kind === 'item') { const i = open?.items.find((x) => x.id === id); if (i) set({ mode: 'plan', panel: 'day', stopId: i.stopId, day: i.day, focusPlace: id }) } else if (st.mode === 'explore') set({ focusPlace: id }); else if (kind === 'stay') set({ mode: 'plan', panel: 'stay', focusPlace: id })
      else { set({ focusPlace: id, mode: 'plan', panel: 'day' }); const p = placeById.get(id) ?? restaurantById.get(id); const stop = p && open?.stops.find((x) => x.cityId === p.cityId); if (stop) set({ stopId: stop.id }) }
    }
    onPerform((a) => {
      if (a.type === 'focusMap') { if (Date.now() - w.lastTouch > 6000) w.go({ center: [a.lon, a.lat], zoom: a.zoom, pitch: a.zoom > 9 ? 45 : 0 }) } else if (a.type === 'fitTrip' || a.type === 'highlightRoute') { const st = useAtlas.getState(), open = st.activeId ? st.trips[st.activeId] : null; if (open && Date.now() - w.lastTouch > 6000) w.fit(tripPoints(open)) }
    })
    const motion = matchMedia('(prefers-reduced-motion: reduce)'), apply = () => w.setReduced(motion.matches)
    apply(); motion.addEventListener('change', apply)
    set((x) => ({ globe: x.globe + 1 }))
    return () => { motion.removeEventListener('change', apply); w.destroy(); world = null }
  }

  const candidates = useMemo(() => (s.mode === 'explore' && s.exploring ? explore(s.exploring, s.rates).slice(0, 16) : []), [s.mode, s.exploring, s.rates])
  const group = useMemo(() => (trip ? Object.values(s.trips).filter((x) => x.groupId === trip.groupId) : []), [trip, s.trips])

  const scene = useMemo((): Scene => {
    const out: Scene = { arcs: [], ground: [], cities: [], stays: [], items: [], places: [], food: [], airports: Object.entries(airports).filter(([code]) => mainAirports.has(code)).map(([code, a]) => ({ at: at(a), props: { code } })) }
    const dot = (id: string, props: Record<string, unknown>): Feature => { const c = city(id); return { at: at(c), props: { id, name: c.name, sub: '', size: 5, color: '#f1eee2', alpha: 1, order: 1, ...props } } }
    if (s.mode === 'explore') {
      const origin = s.request?.originId ?? s.exploring?.originId
      if (origin) out.cities.push(dot(origin, { color: '#ffffff', size: 6, order: 0 }))
      if (s.visiting) {
        out.cities = [dot(s.visiting, { color: COLORS.sun, size: 7, order: 0 })]
        for (const p of places) if (p.cityId === s.visiting) out.places.push({ at: at(p), props: { id: p.id, name: p.name } })
        for (const r of restaurants) if (r.cityId === s.visiting) out.food.push({ at: at(r), props: { id: r.id, name: r.name } })
      } else if (s.request?.intent === 'trip' && s.request.cityIds.length) {
        const ids = s.request.cityIds, home = gateway(city(origin!)).code, first = gateway(city(ids[0])).code, last = gateway(city(ids.at(-1)!)).code
        if (home !== first) out.arcs.push({ id: `draft-out-${home}${first}`, from: airports[home], to: airports[first], color: SUN, width: 3, alpha: 1, flow: true, label: `${home} → ${first}` })
        if (home !== last && last !== first) out.arcs.push({ id: `draft-back-${last}${home}`, from: airports[last], to: airports[home], color: SEA, width: 2, alpha: 0.6, flow: false, label: `${last} → ${home}` })
        ids.slice(1).forEach((b, i) => out.ground.push({ id: `d${i}`, path: groundLeg('rail', ids[i], b)?.path ?? greatCircle(city(ids[i]), city(b), 24), color: COLORS.sun, alpha: 0.9, schematic: !groundLeg('rail', ids[i], b)?.path }))
        ids.forEach((id, i) => out.cities.push(dot(id, { color: COLORS.sun, size: 6, order: i })))
      } else candidates.forEach((c, i) => {
        const on = s.hovered === c.city.id
        out.cities.push(dot(c.city.id, { sub: about(c.total), color: on ? COLORS.sun : c.within ? '#f1eee2' : '#7d8a8a', size: on ? 8 : c.within ? 5.5 : 4, alpha: c.within ? 1 : 0.7, order: on ? -1 : i + 1 }))
        if (origin && (on || i < 5)) out.arcs.push({ id: `c-${c.city.id}`, from: city(origin), to: c.city, color: on ? SUN : SEA, width: on ? 3.4 : 1.6, alpha: on ? 1 : 0.5, flow: on, label: `${c.city.name}, ${about(c.total)}` })
      })
      return out
    }
    if (!trip) return out
    const list = s.mode === 'compare' ? group.slice(0, 5) : [trip]
    list.toReversed().forEach((x) => { const i = list.indexOf(x), part = tripScene(x, SCENARIO[s.mode === 'compare' ? i : 0], x.id === trip.id, s.roads, s.highlight, s.tracks); out.arcs.push(...part.arcs); out.ground.push(...part.ground) })
    if (s.mode === 'plan' && s.panel === 'flights' && s.layers.alternatives) for (const o of s.offers?.offers.slice(0, 8) ?? []) if (o.id !== trip.flight?.id) out.arcs.unshift(...flightArcs(o, o.id, SEA, s.highlight === o.id ? 3.4 : 1.4, s.highlight === o.id ? 1 : 0.4, s.highlight === o.id))
    out.cities.push(dot(trip.originId, { color: '#ffffff', size: 5, order: 0 }))
    const seen = new Set<string>([trip.originId])
    for (const x of list) x.stops.forEach((st, i) => { if (seen.has(st.cityId)) return; seen.add(st.cityId); out.cities.push(dot(st.cityId, { sub: s.mode === 'compare' ? '' : t('{n} nights', { n: st.nights }), color: x.id === trip.id ? COLORS.sun : SCENARIO[list.indexOf(x)].hex, size: st.id === s.stopId ? 8 : 6, order: i + 1 })) })
    for (const st of trip.stops) {
      const on = st.id === s.stopId
      if (on && s.panel === 'stay') staysOf(st).forEach((o, i) => out.stays.push({ at: at(o), props: { id: o.id, label: about(o.nightly), selected: o.id === (s.focusPlace ?? st.stay?.id) || o.id === st.stay?.id, order: i } }))
      else if (hasPlace(st.stay)) out.stays.push({ at: at(st.stay), props: { id: st.stay.id, label: st.stay.name, selected: true, order: 0 } })
      const used = new Set(trip.items.map((i) => i.placeId))
      if (on) dayItems(trip, st.id, s.day).forEach((i, n) => { if (i.lat !== undefined && i.lon !== undefined) out.items.push({ at: [i.lon, i.lat], props: { id: i.id, n: String(n + 1), name: i.title, active: i.id === s.focusPlace } }) })
      for (const p of places) if (p.cityId === st.cityId && !used.has(p.id)) out.places.push({ at: at(p), props: { id: p.id, name: p.name } })
      for (const r of restaurants) if (r.cityId === st.cityId && !used.has(r.id)) out.food.push({ at: at(r), props: { id: r.id, name: r.name } })
    }
    return out
  }, [s.mode, s.visiting, s.request, s.exploring, s.hovered, s.panel, s.offers, s.hotels, s.highlight, s.stopId, s.day, s.focusPlace, s.roads, s.tracks, s.layers.alternatives, candidates, trip, group, show, s.lang, s.named]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void world?.show(scene) }, [scene, s.globe])
  useEffect(() => { void world?.setLayers(s.layers) }, [s.layers, s.globe])
  useEffect(() => { void world?.setLanguage(s.lang) }, [s.lang, s.globe])
  useEffect(() => { const p = s.focusPlace && (placeById.get(s.focusPlace) ?? restaurantById.get(s.focusPlace)); void world?.setFocus(p ? at(p) : null) }, [s.focusPlace, s.globe])

  // The camera moves only when the traveller changes what they are looking at
  const idle = s.mode === 'explore' && !s.request && !s.exploring && !s.visiting
  const looking = s.mode !== 'explore' ? '' : s.visiting ?? (s.request?.intent === 'trip' ? [s.request.originId, ...s.request.cityIds].join() : `${s.exploring?.originId}${s.exploring?.region}`)
  useEffect(() => { if (idle) world?.spin() }, [idle, s.globe])
  useEffect(() => {
    if (!world || s.preview) return
    if (s.mode === 'explore' && s.visiting) return world.go({ center: at(city(s.visiting)), zoom: 11.2, pitch: 40 })
    if (s.mode === 'explore' && s.request?.intent === 'trip') {
      const o = city(s.request.originId), ids = s.request.cityIds, w = world
      w.go({ center: at(o), zoom: 3.4 }, 2200)
      const id = setTimeout(() => { if (Date.now() - w.lastTouch > 3000) w.fit(ids.map((x) => at(city(x))), 4200) }, 3000)
      return () => clearTimeout(id)
    }
    if (s.mode === 'explore' && s.exploring) world.fit([at(city(s.exploring.originId)), ...explore(s.exploring, s.rates).slice(0, 6).map((c) => at(c.city))], 2600)
  }, [looking, s.preview, s.globe]) // eslint-disable-line react-hooks/exhaustive-deps
  const route = trip ? `${trip.id}:${trip.stops.map((x) => x.cityId).join()}` : ''
  useEffect(() => { if (world && trip && !s.preview && s.mode !== 'explore' && !s.stopId) world.fit(tripPoints(trip)) }, [route, s.mode, s.preview, s.stopId, s.front === 'map', s.globe]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const st = trip?.stops.find((x) => x.id === s.stopId)
    if (!world || !trip || !st || s.preview || (s.mode !== 'plan' && s.mode !== 'travel')) return
    const pts = s.panel === 'stay' ? staysOf(st).map(at) : dayItems(trip, st.id, s.day).flatMap((i): LngLat[] => (i.lat !== undefined && i.lon !== undefined ? [[i.lon, i.lat]] : []))
    if (pts.length > 1) world.fit([...pts, ...(st.stay ? [at(st.stay)] : [])], 2000); else world.go({ center: at(city(st.cityId)), zoom: 11.5, pitch: 40 })
  }, [s.stopId, s.day, s.panel, s.mode, s.preview, s.hotels, s.globe]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="world">
      <div ref={box} className="map" />
      {!supported && <p className="nogl">{t('3D is not available in this browser. Everything still works from the panels.')}</p>}
      {hover && <div className="arc-tip" style={{ left: hover.x, top: hover.y }}><strong>{hover.arc.label}</strong><span>{t('Schematic great circle, not the actual flight path')}</span></div>}
    </div>
  )
}
