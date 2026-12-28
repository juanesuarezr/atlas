import { Camera, ChevronLeft, ChevronRight, Maximize, Pause, Play, Video, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { budget } from '../domain/budget.ts'
import { along, distanceKm, greatCircle, type LngLat } from '../domain/geo.ts'
import { addDays, clock, diffDays, local, span } from '../domain/time.ts'
import { dayItems, stopSchedule } from '../domain/trip.ts'
import { hasPlace, invented } from '../domain/providers.ts'
import type { Trip } from '../domain/types.ts'
import { airports, arriveZone, city, departZone, placeById } from '../domain/world.ts'
import { date, t, time } from './i18n.ts'
import { api, say, set, useAtlas } from './store.ts'
import { cls, download, Icon, useMoney } from './ui.tsx'
import { legPath, theWorld, tripPoints } from './world/View.tsx'
import { MODE_NAME } from './panels/icons.ts'

type Scene = { key: string; stop: number; day?: number; title: string; sub: string; facts: string[]; image?: { url: string; credit: string }; hold: number; move: 'fly' | 'path' | 'overview'; at?: LngLat; zoom?: number; bearing?: number; path?: LngLat[]; walk?: { lat: number; lon: number }[] }

function scenes(trip: Trip, money: (n: { amount: number; currency: string }) => string, total: string): Scene[] {
  const out: Scene[] = [], sched = stopSchedule(trip), home = city(trip.originId), pt = (p: { lat: number; lon: number }): LngLat => [p.lon, p.lat]
  const fly = (i: number, stop: number) => trip.flight?.slices[i]?.segments.forEach((g, k) => {
    const a = airports[g.from], b = airports[g.to]
    if (!a || !b) return
    const za = departZone(g), zb = arriveZone(g)
    out.push({ key: `f${i}${k}`, stop, title: `${g.from} → ${g.to}`, sub: t('Schematic route, {km} km', { km: Math.round(distanceKm(a, b)).toLocaleString('en') }), facts: [`${date(local(g.depart, za).date)}, ${time(g.depart, za)} → ${time(g.arrive, zb)} ${t('local time')}`, span((Date.parse(g.arrive) - Date.parse(g.depart)) / 6e4), invented(trip.flight) ? t('Estimated time') : g.carrier], move: 'path', path: greatCircle(a, b), hold: 300 })
  })
  out.push({ key: 'home', stop: -1, title: home.name, sub: t('Your journey starts here'), facts: [date(trip.start, 'long')], move: 'fly', at: pt(home), zoom: 9.5, hold: 1500 })
  fly(0, 0)
  sched.forEach((s, i) => {
    out.push({ key: `c${i}`, stop: i, title: s.city.name, sub: `${date(s.arrive)} → ${date(s.depart)}`, facts: [t('{n} nights', { n: s.nights }), ...(s.stop.stay ? [t(s.stop.stay.name), `${money(s.stop.stay.nightly)} ${t('a night')}`] : [])], move: 'fly', at: pt(s.city), zoom: 11.2, hold: 1800 })
    if (hasPlace(s.stop.stay)) out.push({ key: `s${i}`, stop: i, title: s.stop.stay.name, sub: t('Where you stay'), facts: s.stop.stay.near ? [t('near {x}', { x: s.stop.stay.near })] : [], move: 'fly', at: pt(s.stop.stay), zoom: 15.2, bearing: 30, hold: 1200 })
    for (let d = 0; d <= s.nights; d++) {
      const items = dayItems(trip, s.stop.id, d).filter((x) => x.lat !== undefined)
      items.forEach((x, k) => { const p = x.placeId ? placeById.get(x.placeId) : undefined; out.push({ key: x.id, stop: i, day: diffDays(trip.start, addDays(s.arrive, d)) + 1, title: x.title, sub: `${date(addDays(s.arrive, d))}, ${clock(x.start)}`, facts: [span(x.minutes), t(x.category), ...(x.cost ? [`${money(x.cost)} ${t('per person, estimate')}`] : [])], image: p?.image && { url: p.image.url, credit: `${p.image.artist}, ${p.image.license}` }, move: 'fly', at: [x.lon!, x.lat!], zoom: 15.6, bearing: (k * 65 + d * 40) % 360, hold: 2600, walk: k === 0 ? [...(s.stop.stay ? [s.stop.stay] : []), ...items.map((y) => ({ lat: y.lat!, lon: y.lon! }))].map(({ lat, lon }) => ({ lat, lon })) : undefined }) })
    }
    const leg = trip.legs[i]
    if (leg) out.push({ key: `l${i}`, stop: i + 1, title: `${s.city.name} → ${sched[i + 1].city.name}`, sub: t(MODE_NAME[leg.mode]), facts: [span(leg.minutes), `${Math.round(leg.km)} km`, `${money(leg.price)} ${leg.perPerson ? t('per person, estimate') : t('per car')}`], move: 'path', path: legPath(trip, i, useAtlas.getState().roads).path, hold: 300 })
  })
  if (trip.returnHome && (trip.flight?.slices.length ?? 0) > 1) fly(trip.flight!.slices.length - 1, sched.length - 1)
  out.push({ key: 'end', stop: sched.length, title: trip.name, sub: t('{n} days, {m} destinations', { n: trip.days, m: trip.stops.length }), facts: [t('{x} estimated in total', { x: total })], move: 'overview', hold: 6000 })
  return out
}

export function Preview({ trip }: { trip: Trip }) {
  const { show } = useMoney(), rates = useAtlas((s) => s.rates), only = useAtlas((s) => (s.stopId && s.panel === 'day' ? { stop: s.stopId, day: s.day } : null) && `${s.stopId}|${s.day}`)
  const [whole, setWhole] = useState(true), root = useRef<HTMLDivElement>(null)
  const all = useMemo(() => scenes(trip, show, show(budget(trip, rates).total)), [trip, show, rates])
  const list = useMemo(() => { if (whole || !only) return all; const [id, d] = only.split('|'), ids = new Set(dayItems(trip, id, +d).map((i) => i.id)); return all.filter((s) => ids.has(s.key)) }, [all, whole, only, trip])
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(true), [speed, setSpeed] = useState(1), [recording, setRecording] = useState(false)
  const live = useRef({ playing, speed }), recorder = useRef<MediaRecorder | null>(null)
  live.current = { playing, speed }
  const scene = list[Math.min(at, list.length - 1)]

  useEffect(() => {
    const w = theWorld()
    if (!scene) return
    const stop = new AbortController()
    const wait = (ms: number) => new Promise<void>((done) => { let left = ms, last = performance.now(); const f = (now: number) => { if (stop.signal.aborted) return done(); if (live.current.playing) left -= (now - last) * live.current.speed; last = now; if (left <= 0) done(); else setTimeout(() => f(performance.now()), 50) }; f(last) });
    (async () => {
      if (scene.walk && scene.walk.length > 1) api<{ legs: { path: LngLat[] }[] }>('route', { points: scene.walk.slice(0, 12), mode: 'pedestrian' }, stop.signal).then((r) => w?.setLocal(r.legs.map((l) => l.path))).catch(() => w?.setLocal([])) // no real route, no line
      if (scene.move === 'path') void w?.setLocal([])
      if (w && scene.move === 'path' && scene.path) {
        const p = scene.path, km = p.slice(1).reduce((s, x, i) => s + distanceKm({ lon: p[i][0], lat: p[i][1] }, { lon: x[0], lat: x[1] }), 0), far = km > 1500, edge = far ? 4.6 : km > 300 ? 7.2 : 9, mid = far ? 2.5 : km > 300 ? 5.8 : 8
        await w.follow((x) => along(p, x), (x) => edge + (mid - edge) * Math.sin(Math.PI * x), far ? 9000 : 7000, () => live.current.speed, () => !live.current.playing, stop.signal)
      } else if (w && scene.move === 'overview') { w.fit(tripPoints(trip), 3500); await wait(3500) } else if (w && scene.at) {
        const c = w.camera(), hop = distanceKm({ lon: c.center[0], lat: c.center[1] }, { lon: scene.at[0], lat: scene.at[1] }), ms = Math.min(4200, 1500 + hop * 14) / live.current.speed
        w.go({ center: scene.at, zoom: scene.zoom!, pitch: scene.zoom! > 14 ? 60 : 42, bearing: scene.bearing ?? 0 }, ms, false); await wait(ms * live.current.speed)
      }
      await wait(scene.hold)
      if (stop.signal.aborted) return
      if (at < list.length - 1) setAt(at + 1); else setPlaying(false)
    })()
    return () => { stop.abort(); w?.stop() }
  }, [at, list]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => set({ preview: false })
  const jump = (dir: 1 | -1) => { const now = scene.stop, i = dir > 0 ? list.findIndex((s, k) => k > at && s.stop > now) : list.findLastIndex((s, k) => k < at && s.stop < now); setAt(i < 0 ? (dir > 0 ? list.length - 1 : 0) : dir < 0 ? list.findIndex((s) => s.stop === list[i].stop) : i) }
  const act = useRef({ close, jump })
  act.current = { close, jump }
  useEffect(() => {
    root.current?.focus()
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement) act.current.close(); else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setPlaying((p) => !p) } else if (e.key === 'ArrowRight') act.current.jump(1); else if (e.key === 'ArrowLeft') act.current.jump(-1) }
    addEventListener('keydown', f)
    // However it closes: its button, Escape or the browser's Back
    return () => { removeEventListener('keydown', f); recorder.current?.stop(); void theWorld()?.setLocal([]); if (document.fullscreenElement) void document.exitFullscreen() }
  }, [])
  const shot = async () => { const b = await theWorld()?.screenshot(); if (b) download('atlas-view.png', b, 'image/png'); else say('The view could not be captured.', { bad: true }) }
  const record = () => {
    if (recorder.current) { recorder.current.stop(); return }
    const canvas = theWorld()?.map.getCanvas()
    if (!canvas || typeof MediaRecorder === 'undefined') return say('This browser cannot record video.', { bad: true })
    const parts: Blob[] = [], r = new MediaRecorder(canvas.captureStream(30), { videoBitsPerSecond: 8_000_000 })
    r.ondataavailable = (e) => parts.push(e.data)
    r.onstop = () => { recorder.current = null; setRecording(false); if (parts.length) download(`atlas-preview.${r.mimeType.includes('mp4') ? 'mp4' : 'webm'}`, new Blob(parts, { type: r.mimeType }), r.mimeType) }
    r.start(1000); recorder.current = r; setRecording(true)
  }
  if (!scene) return null
  return <div className="preview" ref={root} tabIndex={-1} role="region" aria-label={t('Trip preview')}>
    <article className="caption" aria-live="polite" key={scene.key}>{scene.image && <figure><img src={scene.image.url} alt="" /><figcaption>{scene.image.credit}</figcaption></figure>}<div>{scene.day && <span className="mono day">{t('Day {n}', { n: scene.day })}</span>}<h2>{scene.title}</h2><p>{scene.sub}</p><ul>{scene.facts.map((f) => <li key={f}>{f}</li>)}</ul></div></article>
    <div className="player">
      <div className="progress" role="group" aria-label={t('Destinations')}>{trip.stops.map((s, i) => { const from = list.findIndex((x) => x.stop === i); return <button type="button" key={s.id} disabled={from < 0} aria-current={scene.stop === i} className={cls(scene.stop > i && 'done')} onClick={() => setAt(from)}>{city(s.cityId).name}</button> })}</div>
      <Icon label={t('Previous destination')} onClick={() => jump(-1)}><ChevronLeft size={20} /></Icon>
      <Icon label={playing ? t('Pause') : t('Play')} onClick={() => { if (!playing && at >= list.length - 1) setAt(0); setPlaying(!playing) }}>{playing ? <Pause size={20} /> : <Play size={20} />}</Icon>
      <Icon label={t('Next destination')} onClick={() => jump(1)}><ChevronRight size={20} /></Icon>
      <button type="button" className="btn quiet" onClick={() => setAt(Math.min(list.length - 1, at + 1))}>{t('Skip')}</button>
      <label><span className="sr">{t('Speed')}</span><select value={speed} onChange={(e) => setSpeed(+e.target.value)}>{[0.5, 1, 1.5, 2, 3].map((x) => <option key={x} value={x}>{x}x</option>)}</select></label>
      {only && <button type="button" className="btn quiet" aria-pressed={!whole} onClick={() => { setWhole(!whole); setAt(0) }}>{whole ? t('Only this day') : t('Whole trip')}</button>}
      <Icon label={t('Save an image')} onClick={shot}><Camera size={18} /></Icon>
      <Icon label={recording ? t('Stop and save the video') : t('Record a video')} aria-pressed={recording} onClick={record}><Video size={18} /></Icon>
      <Icon label={t('Full screen')} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}><Maximize size={18} /></Icon>
      <Icon label={t('Close preview')} onClick={close}><X size={20} /></Icon>
    </div>
  </div>
}
