import { Compass, Layers, Maximize2, Minus, Mountain, Play, Plus, Redo2, Rotate3d, Settings as Gear, Undo2, Undo, FolderOpen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { MODES, type AppMode } from '../domain/commands.ts'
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
import { cls, CurrencyOptions, Icon, Mark, priceNote } from './ui.tsx'
import { theWorld, tripPoints, WorldView } from './world/View.tsx'

const MODE: Record<AppMode, string> = { explore: 'Explore', plan: 'Plan', compare: 'Compare', budget: 'Budget', travel: 'Travel' }

export function App() {
  const s = useAtlas(), trip = useTrip()
  const [layersOpen, setLayers] = useState(false), [tripsOpen, setTrips] = useState(false), [sheet, setSheet] = useState<'peek' | 'half' | 'full'>('half'), panel = useRef<HTMLElement>(null)
  const welcome = s.mode === 'explore' && !s.request && !s.exploring && !s.visiting, showPanel = !welcome && !s.preview && (s.mode === 'explore' || !!trip)
  useEffect(() => { void refreshStatus(); void refreshRates(); void receive(); const f = () => void receive(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  // Without an open trip, the sections lead back to the last one saved in this browser
  const last = Object.values(s.trips).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const go = (m: AppMode) => {
    if (m === 'explore') browse()
    else if (trip) set({ mode: m, stopId: m !== 'plan' ? null : s.stopId ?? (s.panel === 'day' || s.panel === 'stay' ? trip.stops[0]?.id ?? null : null) })
    else if (last) { open(last.id); set({ mode: m }) }
    else { browse(); say('You have no trip yet. Choose a city or a ready route, then press Build this trip.') }
    setSheet('half')
  }
  const page = s.panel === 'overview' ? null : s.stopId
  useEffect(() => { panel.current?.scrollTo(0, 0) }, [s.mode, s.panel, page, s.activeId, s.visiting])
  useEffect(() => { if (s.notice) { const id = setTimeout(() => set({ notice: null }), 7000); return () => clearTimeout(id) } }, [s.notice])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return; e.preventDefault(); if (e.shiftKey) redo(); else undo() }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  // The globe is centred in whatever space the panels leave free
  useEffect(() => {
    const f = () => { const phone = innerWidth < 860, wide = s.mode === 'compare'; theWorld()?.setPadding(phone ? { left: 0, right: 0, top: 50, bottom: showPanel ? innerHeight * 0.42 : welcome ? 220 : 0 } : { left: showPanel ? (wide ? Math.min(760, innerWidth * 0.55) : s.mode === 'explore' ? 480 : 440) : 0, right: 0, top: 40, bottom: s.preview ? 60 : welcome ? 40 : 110 }) }
    f(); addEventListener('resize', f); return () => removeEventListener('resize', f)
  }, [showPanel, welcome, s.mode, s.preview, s.quality])
  const w = () => theWorld()
  return <div className={cls('app', `mode-${s.mode}`, welcome && 'is-welcome', s.preview && 'is-preview', `sheet-${sheet}`)} lang={s.lang}>
    <a className="skip" href="#panel">{t('Skip to planning')}</a>
    <WorldView />
    <header className="top">
      <button type="button" className="brand" aria-label={t('ATLAS, start')} onClick={() => set({ mode: 'explore', request: null, exploring: null, visiting: null, stopId: null })}><Mark /><span>ATLAS</span></button>
      <nav aria-label={t('Modes')}>{MODES.map((m) => <button type="button" key={m} aria-current={s.mode === m ? 'page' : undefined} className={cls(m !== 'explore' && !trip && !last && 'off')} onClick={() => go(m)}>{t(MODE[m])}</button>)}</nav>
      <div className="right">
        <label className="money"><span className="sr">{t('Currency')}</span><select value={s.currency} onChange={(e) => set({ currency: e.target.value })}><CurrencyOptions short /></select></label>
        <button type="button" className="demo-flag" onClick={() => set({ settings: true })} title={t('Prices are synthetic unless marked Live')}>{priceNote(s.mode === 'explore' ? null : trip)}</button>
        <Icon label={t('Undo')} disabled={!s.past.length} onClick={undo}><Undo2 size={17} /></Icon><Icon label={t('Redo')} disabled={!s.future.length} onClick={redo}><Redo2 size={17} /></Icon>
        <Icon label={t('Your trips')} onClick={() => setTrips(true)}><FolderOpen size={17} /></Icon><Icon label={t('Settings and connections')} onClick={() => set({ settings: true })}><Gear size={17} /></Icon>
        {trip && trip.stops.length > 0 && <button type="button" className="btn primary preview-btn" onClick={() => set({ preview: true })}><Play size={14} aria-hidden /> {t('Preview my trip')}</button>}
      </div>
    </header>
    {showPanel && <aside id="panel" ref={panel} className="panel" aria-label={t(MODE[s.mode])}>
      <button type="button" className="grip" aria-label={sheet === 'full' ? t('Shrink panel') : t('Expand panel')} onClick={() => setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek')} />
      {s.mode === 'explore' && <Explore />}
      {trip && s.mode === 'plan' && <Plan trip={trip} />}
      {trip && s.mode === 'compare' && <Compare trip={trip} />}
      {trip && s.mode === 'budget' && <BudgetView trip={trip} />}
      {trip && s.mode === 'travel' && <Travel trip={trip} />}
    </aside>}
    {!s.preview && <div className="controls" role="group" aria-label={t('Map controls')}>
      <Icon label={t('Zoom in')} onClick={() => w()?.zoomBy(1)}><Plus size={17} /></Icon><Icon label={t('Zoom out')} onClick={() => w()?.zoomBy(-1)}><Minus size={17} /></Icon>
      {trip && <Icon label={t('Show the whole trip')} onClick={() => { set({ stopId: null }); w()?.fit(tripPoints(trip)) }}><Maximize2 size={16} /></Icon>}
      <Icon label={t('Tilt or look from above')} onClick={() => w()?.topDown()}><Mountain size={16} /></Icon><Icon label={t('Orbit around this point')} onClick={() => w()?.orbit()}><Rotate3d size={16} /></Icon>
      <Icon label={t('Previous view')} onClick={() => w()?.back()}><Undo size={16} /></Icon><Icon label={t('Face north')} onClick={() => w()?.map.easeTo({ bearing: 0 })}><Compass size={16} /></Icon>
      <Icon label={t('Map layers')} aria-expanded={layersOpen} onClick={() => setLayers(!layersOpen)}><Layers size={16} /></Icon>
    </div>}
    {layersOpen && !s.preview && <LayerPanel />}
    {!s.preview && <footer className="dock">{(s.mode !== 'travel' || !trip) && <Ask welcome={welcome} />}{trip && !welcome && s.mode !== 'explore' && <Ribbon trip={trip} />}</footer>}
    {s.preview && trip && <Preview trip={trip} />}
    {trip && <Printable trip={trip} />}
    {s.settings && <Settings />}{s.connecting && <Connect />}{tripsOpen && <Trips onClose={() => setTrips(false)} />}
    {(s.notice || s.saveError) && <div className={cls('notice', (s.notice?.bad || s.saveError) && 'bad')} role={s.notice?.bad || s.saveError ? 'alert' : 'status'}>{s.saveError ? t('This browser is out of space, so changes are not being saved. Export your trip or delete an old one.') : tError(s.notice!.text)}{s.notice?.undo && <button type="button" onClick={() => { undo(); set({ notice: null }) }}>{t('Undo')}</button>}{s.notice?.connect && <button type="button" onClick={() => set({ connecting: true, notice: null })}>{t('Connect an AI')}</button>}</div>}
  </div>
}
