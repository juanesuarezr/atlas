import { Compass, Layers, List, Luggage, Map as MapIcon, Maximize2, MessageSquare, Minus, Mountain, Play, Plus, Redo2, Rotate3d, Settings as Gear, Undo2, Undo, FolderOpen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { type AppMode } from '../domain/commands.ts'
import { Ask } from './Ask.tsx'
import { t, tError } from './i18n.ts'
import { BudgetView } from './panels/Budget.tsx'
import { Compare } from './panels/Compare.tsx'
import { Explore } from './panels/Explore.tsx'
import { Plan } from './panels/Plan.tsx'
import { Connect } from './panels/Connect.tsx'
import { LayerPanel, Printable, Settings, Trips } from './panels/Settings.tsx'
import { Travel } from './panels/Travel.tsx'
import { Preview } from './Preview.tsx'
import { Ribbon } from './Ribbon.tsx'
import { browse, open, receive, redo, refreshRates, refreshStatus, say, set, undo, useAtlas, useTrip } from './store.ts'
import { Button, cls, CurrencyOptions, Icon, Mark, priceNote } from './ui.tsx'
import { theWorld, tripPoints, WorldView } from './world/View.tsx'

const MODE: Record<AppMode, string> = { explore: 'Explore', plan: 'Plan', compare: 'Compare', budget: 'Budget', travel: 'Travel' }
/** The three moments of a trip. Budget and Compare are part of planning. */
const MOMENTS = [['explore', Compass], ['plan', MapIcon], ['travel', Luggage]] as const

export function App() {
  const s = useAtlas(), trip = useTrip()
  const [layersOpen, setLayers] = useState(false), panel = useRef<HTMLElement>(null)
  const welcome = s.mode === 'explore' && !s.request && !s.exploring && !s.visiting, showPanel = !welcome && !s.preview && (s.mode === 'explore' || !!trip)
  useEffect(() => { void refreshStatus(); void refreshRates(); void receive(); const f = () => void receive(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  // Without an open trip, the sections lead back to the last one saved in this browser
  const last = Object.values(s.trips).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const go = (m: AppMode) => {
    if (m === 'explore') browse()
    else if (trip) set({ mode: m, stopId: m !== 'plan' ? null : s.stopId ?? (s.panel === 'day' || s.panel === 'stay' ? trip.stops[0]?.id ?? null : null) })
    else if (last) { open(last.id); set({ mode: m }) }
    else { browse(); say('You have no trip yet. Choose a city or a ready route, then press Build this trip.') }
  }
  // On a phone one thing fills the screen at a time: the panel, the map or the question
  const drafting = s.mode === 'explore' && !s.visiting && s.request?.intent === 'trip', hero = s.mode === 'plan' && s.panel === 'overview'
  const mappable = s.mode === 'travel' || (s.mode === 'explore' && !drafting) || (s.mode === 'plan' && ['stay', 'day', 'road'].includes(s.panel)), askable = !!trip && s.mode !== 'explore' && s.mode !== 'travel'
  const page = s.panel === 'overview' ? null : s.stopId
  useEffect(() => { panel.current?.scrollTo(0, 0) }, [s.mode, s.panel, page, s.activeId, s.visiting])
  useEffect(() => { if (s.notice) { const id = setTimeout(() => set({ notice: null }), 7000); return () => clearTimeout(id) } }, [s.notice])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return; e.preventDefault(); if (e.shiftKey) redo(); else undo() }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  // The globe is centred in whatever space the panels leave free
  useEffect(() => {
    const f = () => { const phone = innerWidth < 860, wide = s.mode === 'compare'; theWorld()?.setPadding(phone ? { left: 0, right: 0, top: hero && s.front !== 'map' ? 96 : 50, bottom: s.preview ? 60 : welcome ? 330 : hero && s.front !== 'map' ? Math.max(0, innerHeight - 232) : 110 } : { left: showPanel ? (wide ? Math.min(760, innerWidth * 0.55) : s.mode === 'explore' ? 480 : 440) : 0, right: 0, top: 40, bottom: s.preview ? 60 : welcome ? 40 : 110 }) }
    f(); addEventListener('resize', f); return () => removeEventListener('resize', f)
  }, [showPanel, welcome, hero, s.front, s.mode, s.preview, s.globe])
  const w = () => theWorld(), askHere = () => { flushSync(() => set({ front: 'ask' })); document.getElementById('ask')?.focus() }
  return <div className={cls('app', `mode-${s.mode}`, welcome && 'is-welcome', s.preview && 'is-preview', `front-${s.front}`, !trip && !last && 'no-trip')} lang={s.lang}>
    <a className="skip" href="#panel">{t('Skip to planning')}</a>
    <WorldView />
    <header className="top">
      <button type="button" className="brand" aria-label={t('ATLAS, start')} onClick={() => set({ mode: 'explore', request: null, exploring: null, visiting: null, stopId: null })}><Mark /><span>ATLAS</span></button>
      <nav aria-label={t('Modes')}>{MOMENTS.map(([m, I]) => <button type="button" key={m} aria-current={s.mode === m || (m === 'plan' && ['compare', 'budget'].includes(s.mode)) ? 'page' : undefined} className={cls(m !== 'explore' && !trip && !last && 'off')} onClick={() => go(m)}><I size={20} aria-hidden />{t(MODE[m])}</button>)}</nav>
      <div className="right">
        <label className="money"><span className="sr">{t('Currency')}</span><select value={s.currency} onChange={(e) => set({ currency: e.target.value })}><CurrencyOptions short /></select></label>
        <button type="button" className="demo-flag" onClick={() => set({ settings: true })} title={t('Estimates by ATLAS until you choose a real price')}>{priceNote(s.mode === 'explore' ? null : trip)}</button>
        <Icon label={t('Undo')} disabled={!s.past.length} onClick={undo}><Undo2 size={17} /></Icon><Icon label={t('Redo')} disabled={!s.future.length} onClick={redo}><Redo2 size={17} /></Icon>
        {askable && <Icon className="ask-here" label={t('Ask for a change')} onClick={askHere}><MessageSquare size={17} /></Icon>}
        <Icon label={t('Your trips')} onClick={() => set({ listing: true })}><FolderOpen size={17} /></Icon><Icon label={t('Settings and connections')} onClick={() => set({ settings: true })}><Gear size={17} /></Icon>
        {trip && trip.stops.length > 0 && <button type="button" className="btn primary preview-btn" onClick={() => set({ preview: true })}><Play size={14} aria-hidden /> {t('Preview my trip')}</button>}
      </div>
    </header>
    {showPanel && <aside id="panel" ref={panel} className="panel" aria-label={t(MODE[s.mode])}>
      {s.named < 1 ? <p className={cls('panel-body', !s.named && 'loading')} role="status">{t(s.named ? 'Part of ATLAS could not be loaded. Check your connection and reload the page.' : 'Loading')}</p> : <>
        {s.mode === 'explore' && <Explore />}
        {trip && s.mode === 'plan' && <Plan trip={trip} />}
        {trip && s.mode === 'compare' && <Compare trip={trip} />}
        {trip && s.mode === 'budget' && <BudgetView trip={trip} />}
        {trip && s.mode === 'travel' && <Travel trip={trip} />}
      </>}
    </aside>}
    {showPanel && (mappable || (hero && askable) || s.front === 'map') && <div className="pills">
      {(mappable || s.front === 'map') && <Button onClick={() => set({ front: s.front === 'map' ? 'panel' : 'map' })}>{s.front === 'map' ? <List size={17} aria-hidden /> : <MapIcon size={17} aria-hidden />} {s.front === 'map' ? t('Back to the list') : t('Map')}</Button>}
      {hero && askable && s.front !== 'map' && <Button onClick={askHere}><MessageSquare size={17} aria-hidden /> {t('Ask for a change')}</Button>}
    </div>}
    {(s.front === 'ask' || s.proposal) && <button type="button" className="scrim" aria-label={t('Close')} onClick={() => set({ front: 'panel' })} />}
    {!s.preview && <div className="controls" role="group" aria-label={t('Map controls')}>
      <Icon label={t('Zoom in')} onClick={() => w()?.zoomBy(1)}><Plus size={17} /></Icon><Icon label={t('Zoom out')} onClick={() => w()?.zoomBy(-1)}><Minus size={17} /></Icon>
      {trip && <Icon label={t('Show the whole trip')} onClick={() => { set({ stopId: null }); w()?.fit(tripPoints(trip)) }}><Maximize2 size={16} /></Icon>}
      <Icon label={t('Tilt or look from above')} onClick={() => w()?.topDown()}><Mountain size={16} /></Icon><Icon label={t('Orbit around this point')} onClick={() => w()?.orbit()}><Rotate3d size={16} /></Icon>
      <Icon label={t('Previous view')} onClick={() => w()?.back()}><Undo size={16} /></Icon><Icon label={t('Face north')} onClick={() => w()?.map.easeTo({ bearing: 0 })}><Compass size={16} /></Icon>
      <Icon label={t('Map layers')} aria-expanded={layersOpen} onClick={() => setLayers(!layersOpen)}><Layers size={16} /></Icon>
    </div>}
    {layersOpen && !s.preview && <LayerPanel />}
    {!s.preview && <footer className="dock">{(s.mode !== 'travel' || !trip || s.proposal) && <Ask welcome={welcome} />}{trip && !welcome && s.mode !== 'explore' && <Ribbon trip={trip} />}</footer>}
    {s.preview && trip && <Preview trip={trip} />}
    {trip && <Printable trip={trip} />}
    {s.settings && <Settings />}{s.connecting && <Connect />}{s.listing && <Trips onClose={() => set({ listing: false })} />}
    {(s.notice || s.saveError) && <div className={cls('notice', (s.notice?.bad || s.saveError) && 'bad')} role={s.notice?.bad || s.saveError ? 'alert' : 'status'}>{s.saveError ? t('This browser is out of space, so changes are not being saved. Export your trip or delete an old one.') : tError(s.notice!.text)}{s.notice?.undo && <button type="button" onClick={() => { undo(); set({ notice: null }) }}>{t('Undo')}</button>}{s.notice?.connect && <button type="button" onClick={() => set({ connecting: true, notice: null })}>{t('Connect an AI')}</button>}</div>}
  </div>
}
