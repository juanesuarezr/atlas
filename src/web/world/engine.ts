import { AttributionControl, Map as MapLibre, type GeoJSONSource, setWorkerUrl, type MapLayerMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { bounds, subsolar, type LngLat } from '../../domain/geo.ts'
import type { LayerId } from '../../domain/commands.ts'
import { ArcLayer, type Arc } from './arcs.ts'
import { style } from './style.ts'

export type Feature = { at: LngLat; props: Record<string, unknown> }
export type Ground = { path: LngLat[]; color: string; alpha: number; schematic: boolean; id: string }
export type Scene = { arcs: Arc[]; ground: Ground[]; cities: Feature[]; stays: Feature[]; items: Feature[]; places: Feature[]; food: Feature[]; airports: Feature[] }
export type Pick = { kind: 'city' | 'stay' | 'item' | 'place' | 'food'; id: string }
export type Camera = { center: LngLat; zoom: number; pitch?: number; bearing?: number }
export type LayerState = Record<string, 'loading' | 'ready' | 'error'>

setWorkerUrl(workerUrl)
const LAYER_IDS: Record<LayerId, string[]> = {
  airports: ['airports', 'airport-code'], attractions: ['places', 'places-name', 'places-cluster', 'places-count'], restaurants: ['food', 'food-name', 'food-cluster', 'food-count'], stays: ['stays'], terrain: ['hillshade'], buildings: ['buildings'], transit: ['transit'], night: ['night'], graticule: ['graticule'], alternatives: [], rain: ['rain'], ferries: ['ferries'], cycling: ['cycling'],
}
const points = (list: Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: list.map((f) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: f.at }, properties: f.props })) })

/** Night side as nested polygons, so the terminator fades instead of cutting. */
export function nightPolygons(now: Date): GeoJSON.FeatureCollection {
  const s = subsolar(now), rad = Math.PI / 180
  return {
    type: 'FeatureCollection', features: [0, -4, -8, -12, -17].map((altitude) => {
      const ring: LngLat[] = []
      for (let lon = -180; lon <= 180; lon += 3) {
        // Solve sin(alt) = sin(lat) sin(dec) + cos(lat) cos(dec) cos(H) for the latitude
        const a = Math.sin(s.lat * rad), b = Math.cos(s.lat * rad) * Math.cos((lon - s.lon) * rad), r = Math.hypot(a, b), x = Math.max(-1, Math.min(1, Math.sin(altitude * rad) / r))
        const phi = Math.atan2(b, a), lat = s.lat >= 0 ? Math.asin(x) - phi : Math.PI - Math.asin(x) - phi
        ring.push([lon, Math.max(-85, Math.min(85, ((((lat / rad + 180) % 360) + 360) % 360) - 180))])
      }
      const pole = s.lat >= 0 ? -85 : 85
      return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, [180, pole], [-180, pole], ring[0]]] } }
    }),
  }
}
const graticule = (): GeoJSON.FeatureCollection => {
  const line = (coordinates: LngLat[]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })
  const range = (a: number, b: number, s: number) => Array.from({ length: Math.floor((b - a) / s) + 1 }, (_, i) => a + i * s)
  return { type: 'FeatureCollection', features: [...range(-180, 165, 15).map((x) => line(range(-80, 80, 4).map((y): LngLat => [x, y]))), ...range(-75, 75, 15).map((y) => line(range(-180, 180, 4).map((x): LngLat => [x, y])))] }
}

export class World {
  map: MapLibre
  arcs = new ArcLayer()
  onPick: (p: Pick) => void = () => {}
  onHover: (h: { x: number; y: number; arc: Arc } | null) => void = () => {}
  onLayers: (s: LayerState) => void = () => {}
  lastTouch = 0
  private reduced = false
  private previous: Camera[] = []
  private motion = 0
  private aim: (() => void) | null = null
  private ready: Promise<void>
  private states: LayerState = {}
  private arcKey = ''
  private terrain = true

  constructor(container: HTMLElement, quality: 'high' | 'low') {
    this.map = new MapLibre({
      container, style: style(), center: [-62, 14], zoom: 2.05, minZoom: 0.6, maxZoom: 18, maxPitch: 75, attributionControl: false, pixelRatio: quality === 'low' ? 1 : Math.min(devicePixelRatio, 2),
      canvasContextAttributes: { antialias: quality === 'high', preserveDrawingBuffer: true, powerPreference: 'high-performance' }, fadeDuration: 200, clickTolerance: 5,
    })
    this.map.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    this.map.getCanvas().setAttribute('aria-label', 'Interactive globe. Every action on it is also available in the panels.')
    const touched = (e: { originalEvent?: unknown }) => { if (e.originalEvent) { this.lastTouch = Date.now(); this.halt() } }
    for (const e of ['mousedown', 'touchstart', 'wheel'] as const) this.map.on(e, touched)
    this.map.getCanvas().addEventListener('keydown', () => { this.lastTouch = Date.now(); this.halt() })
    this.ready = new Promise((done) => this.map.once('load', () => {
      this.map.addLayer(this.arcs, 'airports')
      // Small screens start with the credits folded behind their (i) button
      if (container.clientWidth < 860) { const c = container.querySelector('.maplibregl-ctrl-attrib'); c?.classList.remove('maplibregl-compact-show'); c?.removeAttribute('open') }
      this.source('night').setData(nightPolygons(new Date())); this.source('graticule').setData(graticule())
      done()
    }))
    this.map.on('error', (e) => { const id = (e as { sourceId?: string }).sourceId; if (id) this.state(id, 'error'); else console.warn('Map:', e.error?.message) })
    this.map.on('sourcedata', (e) => { if (e.sourceId && e.isSourceLoaded) this.state(e.sourceId, 'ready') })
    this.map.on('sourcedataloading', (e) => { if (e.sourceId && this.states[e.sourceId] !== 'ready') this.state(e.sourceId, 'loading') })
    this.bind()
  }
  private state(id: string, s: LayerState[string]) { if (this.states[id] !== s) { this.states = { ...this.states, [id]: s }; this.onLayers(this.states) } }
  private source(id: string) { return this.map.getSource(id) as GeoJSONSource }

  private bind() {
    const kinds = { cities: 'city', 'cities-name': 'city', stays: 'stay', items: 'item', places: 'place', food: 'food' } as const
    for (const [layer, kind] of Object.entries(kinds)) {
      this.map.on('click', layer, (e: MapLayerMouseEvent) => { e.preventDefault(); const id = e.features?.[0]?.properties.id; if (id) this.onPick({ kind, id: String(id) }) })
      this.map.on('mouseenter', layer, () => { this.map.getCanvas().style.cursor = 'pointer' })
      this.map.on('mouseleave', layer, () => { this.map.getCanvas().style.cursor = '' })
    }
    for (const s of ['places', 'food']) this.map.on('click', `${s}-cluster`, async (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (f) this.go({ center: (f.geometry as GeoJSON.Point).coordinates as LngLat, zoom: await this.source(s).getClusterExpansionZoom(f.properties.cluster_id) })
    })
    const hover = (e: { point: { x: number; y: number } }) => { const arc = this.arcs.pick(e.point.x, e.point.y); this.onHover(arc && { ...e.point, arc }) }
    this.map.on('mousemove', hover); this.map.on('click', hover)
    this.map.on('mouseout', () => this.onHover(null))
  }

  async show(s: Scene) {
    await this.ready
    for (const k of ['cities', 'stays', 'items', 'places', 'food', 'airports'] as const) this.source(k).setData(points(s[k]))
    this.source('ground').setData({ type: 'FeatureCollection', features: s.ground.map((g) => ({ type: 'Feature', properties: { color: g.color, alpha: g.alpha, schematic: g.schematic, id: g.id }, geometry: { type: 'LineString', coordinates: g.path } })) })
    const key = s.arcs.map((a) => a.id).join()
    this.arcs.set(s.arcs, key !== this.arcKey)
    this.arcKey = key
  }
  async setLocal(paths: LngLat[][]) { await this.ready; this.source('local').setData({ type: 'FeatureCollection', features: paths.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) }) }
  async setArea(g: GeoJSON.FeatureCollection | null) { await this.ready; this.source('area').setData(g ?? { type: 'FeatureCollection', features: [] }) }
  async setFocus(at: LngLat | null) { await this.ready; this.source('focus').setData(points(at ? [{ at, props: {} }] : [])) }
  async setLayers(on: Record<LayerId, boolean>) {
    await this.ready
    for (const [id, layers] of Object.entries(LAYER_IDS)) for (const l of layers) this.map.setLayoutProperty(l, 'visibility', on[id as LayerId] ? 'visible' : 'none')
    if (this.terrain !== on.terrain || !this.map.getTerrain() === on.terrain) { this.terrain = on.terrain; this.map.setTerrain(on.terrain ? { source: 'dem', exaggeration: 1.25 } : null) }
  }
  /** Place names on the map follow the interface language when OpenStreetMap has them. */
  async setLanguage(lang: string) { await this.ready; for (const id of ['country-label', 'city-label', 'area-label', 'road-label']) this.map.setLayoutProperty(id, 'text-field', ['coalesce', ['get', `name:${lang}`], ['get', 'name:latin'], ['get', 'name:en'], ['get', 'name']]) }
  setReduced(on: boolean) { this.reduced = on; this.arcs.still = on; this.map.triggerRepaint() }
  /** Changing the padding stops a flight in progress, so the last move is aimed again at the new centre. */
  setPadding(p: { left: number; right: number; top: number; bottom: number }) {
    if (this.map.isMoving() && this.aim && !this.motion) { this.map.stop(); this.map.setPadding(p); this.aim() } else this.map.easeTo({ padding: p, duration: this.reduced ? 0 : 500 })
  }

  // ------------------------------------------------------------ camera
  camera = (): Camera => ({ center: this.map.getCenter().toArray() as LngLat, zoom: this.map.getZoom(), pitch: this.map.getPitch(), bearing: this.map.getBearing() })
  private remember() { this.previous.push(this.camera()); if (this.previous.length > 12) this.previous.shift() }
  private halt() { cancelAnimationFrame(this.motion); this.motion = 0 }
  stop() { this.halt(); this.map.stop() }

  go(c: Camera, ms?: number, keep = true) {
    this.halt()
    this.aim = () => this.go(c, ms, false)
    if (keep) this.remember()
    const to = { center: c.center, zoom: c.zoom, pitch: c.pitch ?? 0, bearing: c.bearing ?? 0 }
    if (this.reduced) this.map.jumpTo(to)
    // An undefined duration would replace MapLibre's own when the camera is already there, and break the sum
    else this.map.flyTo({ ...to, ...(ms !== undefined && { duration: ms }), curve: 1.35, speed: 0.9, maxDuration: 6500, essential: true })
  }
  fit(pts: LngLat[], ms = 2200) {
    if (!pts.length) return
    this.frame(pts, ms)
    this.aim = () => this.frame(pts, ms)
  }
  private frame(pts: LngLat[], ms: number) {
    if (pts.length === 1) return this.go({ center: pts[0], zoom: 10.5, pitch: 35 }, ms)
    const [w, s, e, n] = bounds(pts), span = Math.max(e - w, (n - s) * 1.6)
    const box = this.map.getContainer(), pad = this.map.getPadding(), free = box.clientHeight - pad.top! - pad.bottom!, strip = free < 300
    // Beyond a hemisphere a bounding box means nothing: look at the middle from far away
    if (span > 95) return this.go({ center: [(w + e) / 2, Math.max(-35, Math.min(50, (s + n) / 2 + (span > 150 ? 18 : 0)))], zoom: Math.log2(Math.min(box.clientWidth - pad.left! - pad.right!, strip ? free * 1.3 : box.clientHeight) / 330) + 0.62 }, ms)
    const cam = this.map.cameraForBounds([w, s, e, n], { padding: strip ? free * 0.16 : 70, maxZoom: 13 })
    if (cam?.center) { const c = cam.center as { lng: number; lat: number }; this.go({ center: [c.lng, c.lat], zoom: Math.max(strip ? 0.4 : 1.4, (cam.zoom ?? 4) - 0.15), pitch: span < 25 ? 28 : 0 }, ms) }
  }
  back() { const c = this.previous.pop(); if (c) this.go(c, 1600, false) }
  topDown() { const c = this.camera(), flat = (c.pitch ?? 0) > 5; this.map.easeTo({ pitch: flat ? 0 : 58, bearing: flat ? 0 : c.bearing, duration: this.reduced ? 0 : 900 }) }
  zoomBy(n: number) { this.lastTouch = Date.now(); this.halt(); this.map.easeTo({ zoom: this.map.getZoom() + n, duration: this.reduced ? 0 : 350 }) }
  /** Slow rotation that ends the moment the traveller touches the map. */
  spin() {
    if (this.reduced) return
    this.halt()
    let t = performance.now()
    const step = (now: number) => { const c = this.map.getCenter(); this.map.jumpTo({ center: [c.lng + (now - t) * 0.0022, c.lat] }); t = now; this.motion = requestAnimationFrame(step) }
    this.motion = requestAnimationFrame(step)
  }
  orbit() {
    if (this.reduced) return
    if (this.motion) return this.halt()
    let t = performance.now()
    if (this.map.getPitch() < 40) this.map.setPitch(52)
    const step = (now: number) => { this.map.setBearing(this.map.getBearing() + (now - t) * 0.008); t = now; this.motion = requestAnimationFrame(step) }
    this.motion = requestAnimationFrame(step)
  }
  /** Follows a path frame by frame. Resolves true at the end, false when interrupted. */
  follow(path: (t: number) => LngLat, zoom: (t: number) => number, ms: number, speed: () => number, paused: () => boolean, signal: AbortSignal): Promise<boolean> {
    this.halt()
    if (this.reduced) { this.map.jumpTo({ center: path(1), zoom: zoom(1), pitch: 0 }); return Promise.resolve(!signal.aborted) }
    return new Promise((done) => {
      let t = 0, last = performance.now()
      const step = (now: number) => {
        if (signal.aborted) return done(false)
        if (!paused()) t = Math.min(1, t + ((now - last) * speed()) / ms)
        last = now
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
        if (!paused()) this.map.jumpTo({ center: path(e), zoom: zoom(e), pitch: Math.min(45, this.map.getPitch()) })
        if (t >= 1) return done(true)
        this.motion = requestAnimationFrame(step)
      }
      this.motion = requestAnimationFrame(step)
    })
  }
  screenshot = (): Promise<Blob | null> => new Promise((done) => { this.map.once('render', () => this.map.getCanvas().toBlob(done, 'image/png')); this.map.triggerRepaint() })
  destroy() { this.halt(); this.map.remove() }
}
