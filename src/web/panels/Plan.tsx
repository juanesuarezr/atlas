import { ArrowDown, ArrowUp, BedDouble, CalendarDays, ChevronDown, Compass, FileText, Lock, LockOpen, Map as MapIcon, Plane, Play, Share2, Trash2, TriangleAlert } from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import { budget } from '../../domain/budget.ts'
import { conflicts, days, setLeg, stopSchedule, type Conflict } from '../../domain/trip.ts'
import type { CommandName } from '../../domain/commands.ts'
import { connections, invented } from '../../domain/providers.ts'
import { clock, span } from '../../domain/time.ts'
import type { Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { date, t } from '../i18n.ts'
import { commit, dropItems, patch, resolve, run, set, share, useAtlas, visit } from '../store.ts'
import { Button, cls, Icon, Stepper, Tabs, Text, useMoney } from '../ui.tsx'
import { DayView } from './Day.tsx'
import { MODE_ICON, MODE_NAME } from './icons.ts'
import { Ways } from './Ways.tsx'
import { Flights } from './Flights.tsx'
import { PlaceSearch } from './Place.tsx'
import { RoadView } from './Road.tsx'
import { Stays } from './Stays.tsx'

export function Conflicts({ list }: { list: Conflict[] }) {
  if (!list.length) return null
  return <ul className="conflicts" aria-label={t('Things to resolve')}>{list.map((c) => <li key={c.id} className={c.severity}><TriangleAlert size={15} aria-hidden /><div><p><Text m={c.msg} /></p>{(c.fix || c.itemId) && <p className="acts">{c.fix && <button type="button" onClick={() => run(c.fix!.command as CommandName, c.fix!.args)}><Text m={c.fix.label} /></button>}{c.itemId && <button type="button" onClick={() => run('removeActivity', { itemId: c.itemId })}>{t('Remove it')}</button>}</p>}</div></li>)}</ul>
}
/** One line for everything that needs attention. The details stay closed until asked for. */
function Attention({ list }: { list: Conflict[] }) {
  const [open, setOpen] = useState(false), [tried, setTried] = useState(''), stuck = list.filter((c) => c.itemId), ids = list.map((c) => c.id).join()
  if (!list.length) return null
  return <section className="attention" aria-label={t('Things to resolve')}>
    <div className="row spread"><button type="button" className="alert-line" aria-expanded={open} onClick={() => setOpen(!open)}><TriangleAlert size={16} aria-hidden />{list.length === 1 ? t('1 thing to adjust') : t('{n} things to adjust', { n: list.length })}<ChevronDown size={15} aria-hidden /></button>{stuck.length > 0 && tried === ids ? <Button onClick={() => dropItems(stuck.map((c) => c.itemId!))}>{t('Remove what does not fit')}</Button> : list.some((c) => c.fix) && <Button onClick={() => setTried(resolve())}>{t('Fix it for me')}</Button>}</div>
    {open && <Conflicts list={list} />}
  </section>
}

const TABS = [['overview', 'Route'], ['day', 'Days'], ['flights', 'Flights'], ['stay', 'Stays'], ['budget', 'Budget'], ['compare', 'Compare'], ['road', 'Road']] as const
/** Every part of planning in one row. Budget and Compare are modes of their own because the map changes with them. */
export function TripTabs({ trip }: { trip: Trip }) {
  const mode = useAtlas((s) => s.mode), panel = useAtlas((s) => s.panel), now = mode === 'plan' ? panel : mode
  const go = (p: (typeof TABS)[number][0]) => p === 'budget' || p === 'compare' ? set({ mode: p, stopId: null }) : set({ mode: 'plan', panel: p, focusPlace: null, ...((p === 'stay' || p === 'day') && !useAtlas.getState().stopId && trip.stops[0] ? { stopId: trip.stops[0].id, day: 0 } : {}), ...(p === 'overview' || p === 'flights' || p === 'road' ? { stopId: null } : {}) })
  return <Tabs label={t('Trip sections')} value={now as (typeof TABS)[number][0]} options={TABS.filter(([v]) => v !== 'road' || trip.road).map(([v, name]) => [v, t(name)])} onChange={go} />
}

export function Plan({ trip }: { trip: Trip }) {
  const panel = useAtlas((s) => s.panel)
  return (
    <div className="panel-body">
      <TripTabs trip={trip} />
      {panel === 'overview' && <>
        <div className="hero"><button type="button" className="hero-map" aria-label={t('See the map')} onClick={() => set({ front: 'map' })} /><Button onClick={() => set({ front: 'map' })}><MapIcon size={16} aria-hidden /> {t('See the map')}</Button>{trip.stops.length > 0 && <Button kind="primary" onClick={() => set({ preview: true })}><Play size={14} aria-hidden /> {t('Preview my trip')}</Button>}</div>
        <div className="under"><Overview trip={trip} /></div></>}
      {panel === 'flights' && <Flights trip={trip} />}
      {panel === 'stay' && <Stays trip={trip} />}
      {panel === 'day' && <DayView trip={trip} />}
      {panel === 'road' && trip.road && <RoadView trip={trip} />}
    </div>
  )
}

const NONE: string[] = []
function Overview({ trip }: { trip: Trip }) {
  const { about } = useMoney(), rates = useAtlas((s) => s.rates), openId = useAtlas((s) => s.stopId), [way, setWay] = useState<string | null>(null), [view, setView] = useState<'route' | 'calendar'>('route'), [drag, setDrag] = useState<string | null>(null), [basics, setBasics] = useState(false)
  const sched = useMemo(() => stopSchedule(trip), [trip]), problems = useMemo(() => conflicts(trip).filter((c) => c.severity !== 'info'), [trip]), people = trip.travelers.length
  const drop = (e: DragEvent, to: number) => { e.preventDefault(); if (drag) run('moveDestination', { stopId: drag, position: to }); setDrag(null) }
  return <>
    <header className="trip-head"><div className="row spread"><h2>{trip.name}</h2><span className="row"><Icon label={t('Share by link')} onClick={() => void share(trip)}><Share2 size={18} /></Icon><Icon label={view === 'route' ? t('Calendar') : t('Route')} onClick={() => setView(view === 'route' ? 'calendar' : 'route')}>{view === 'route' ? <CalendarDays size={18} /> : <FileText size={18} />}</Icon></span></div>
      <button type="button" className="fold dates" aria-expanded={basics} onClick={() => setBasics(!basics)}>{date(trip.start)} → {date(days(trip).at(-1)!.date)}, {people === 1 ? t('1 traveller') : t('{n} travellers', { n: people })}, {about(budget(trip, rates).total)} <ChevronDown size={15} aria-label={t('Change dates and travellers')} /></button></header>
    {basics && <div className="form">
      <div className="field"><span>{t('Travellers')}</span><Stepper label={t('Travellers')} value={people} min={1} max={12} onChange={(travelers) => run('updateTripConstraints', { travelers })} /></div>
      <div className="field"><span>{t('Days')}</span><Stepper label={t('Days')} value={trip.days} min={Math.max(2, trip.stops.length + 1)} max={120} onChange={(n) => run('updateTripConstraints', { days: n })} /></div>
      <label>{t('Leaving')}<input type="date" value={trip.start} onChange={(e) => e.target.value && run('updateTripConstraints', { start: e.target.value })} /></label>
      <p className="hint wide">{t('Changing dates, days or travellers estimates the flight again. A price you saved yourself stays until you remove it.')}</p>
    </div>}
    <Attention list={problems} />
    {view === 'calendar' ? <Calendar trip={trip} /> : <ol className="stops">
      {trip.flight && <li className="leg"><Plane size={15} aria-hidden /><button type="button" onClick={() => set({ panel: 'flights', stopId: null })}>{t('Flight from {x}', { x: city(trip.originId).name })}, {connections(trip.flight) ? t('{n} connections in total', { n: connections(trip.flight) }) : t('nonstop')}</button></li>}
      {sched.map((s, i) => {
        const leg = trip.legs[i], L = leg && MODE_ICON[leg.mode], stop = s.stop, open = openId === stop.id, timed = leg?.source.provider === 'Transitous'
        return [
          <li key={stop.id} className={cls('stop', open && 'open', drag === stop.id && 'dragging')} draggable={!stop.locked} onDragStart={(e) => { setDrag(stop.id); e.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, i)}>
            <button type="button" className="stop-name" aria-expanded={open} onClick={() => set({ stopId: open ? null : stop.id, day: 0, focusPlace: null })}><strong>{s.city.name}</strong><small>{date(s.arrive)}, {t('{n} nights', { n: stop.nights })}</small>{stop.locked && <Lock size={13} aria-label={t('Locked')} />}<ChevronDown size={16} aria-hidden /></button>
            {open && <div className="stop-more">
              <button type="button" onClick={() => set({ panel: 'stay' })}><BedDouble size={15} aria-hidden />{stop.stay ? <>{t(stop.stay.name)}<small>{t(invented(stop.stay) ? 'about {x} a night' : '{x} a night', { x: about(stop.stay.nightly) })}</small></> : t('Choose a place to stay')}</button>
              <button type="button" onClick={() => set({ panel: 'day', day: 0 })}><CalendarDays size={15} aria-hidden />{t('{n} activities', { n: trip.items.filter((x) => x.stopId === stop.id).length })}</button>
              <button type="button" onClick={() => visit(s.city.id)}><Compass size={15} aria-hidden />{t('Tours, food and stays')}</button>
              <div className="row spread">
                <Stepper label={t('Nights in {x}', { x: s.city.name })} value={stop.nights} min={1} max={60} unit={t(stop.nights === 1 ? 'night' : 'nights')} onChange={(nights) => { run('setNights', { stopId: stop.id, nights }); set({ kept: stop.id }) }} />
                <div className="tools">
                  <Icon label={t('Move {x} earlier', { x: s.city.name })} disabled={!i} onClick={() => run('moveDestination', { stopId: stop.id, position: i - 1 })}><ArrowUp size={15} /></Icon>
                  <Icon label={t('Move {x} later', { x: s.city.name })} disabled={i === sched.length - 1} onClick={() => run('moveDestination', { stopId: stop.id, position: i + 1 })}><ArrowDown size={15} /></Icon>
                  <Lockable locked={stop.locked} name={s.city.name} onToggle={() => lockStop(trip, stop.id)} />
                  <Icon label={t('Remove {x}', { x: s.city.name })} disabled={stop.locked} onClick={() => { run('removeDestination', { stopId: stop.id }); set({ stopId: null }) }}><Trash2 size={15} /></Icon>
                </div>
              </div>
            </div>}
          </li>,
          leg && L && <li key={`${stop.id}-leg`} className="leg"><button type="button" className="leg-bar" aria-expanded={way === stop.id} onClick={() => setWay(way === stop.id ? null : stop.id)}><L size={15} aria-hidden /><span><span className="sr">{t('How to get to {x}', { x: sched[i + 1].city.name })}: </span>{t(MODE_NAME[leg.mode])}, {timed ? `${clock(leg.departMin)}, ${span(leg.minutes)}` : t('about {x}', { x: span(leg.minutes) })}</span><ChevronDown size={15} aria-hidden /></button>
            {way === stop.id && <Ways from={s.city.id} to={sched[i + 1].city.id} day={s.depart} party={people} current={timed ? undefined : leg.mode} locked={leg.locked} onPick={(l) => { if (l.source.provider === 'Transitous') commit(setLeg(trip, i, l)); else run('setTransport', { stopId: stop.id, mode: l.mode }); setWay(null) }} />}</li>,
        ]
      })}
      {trip.flight && trip.flight.slices.length > 1 && <li className="leg"><Plane size={15} aria-hidden /><button type="button" onClick={() => set({ panel: 'flights', stopId: null })}>{t('Flight back to {x}', { x: city(trip.originId).name })}</button></li>}
    </ol>}
    <PlaceSearch label={t('Add a destination')} near={city(trip.stops.at(-1)?.cityId ?? trip.originId)} hide={trip.road ? NONE : [trip.originId]} onPick={([cityId]) => run('addDestination', { cityId })} />
    <Button kind="primary" onClick={() => set({ mode: 'compare' })}>{t('Improve this trip')}</Button>
  </>
}
const lockStop = (trip: Trip, id: string) => patch({ stops: trip.stops.map((s) => (s.id === id ? { ...s, locked: !s.locked } : s)) })
export const Lockable = ({ locked, name, onToggle }: { locked: boolean; name: string; onToggle: () => void }) => <Icon label={locked ? t('Unlock {x}', { x: name }) : t('Lock {x}', { x: name })} aria-pressed={locked} onClick={onToggle}>{locked ? <Lock size={15} /> : <LockOpen size={15} />}</Icon>

function Calendar({ trip }: { trip: Trip }) {
  const list = days(trip), lead = (new Date(trip.start).getUTCDay() + 6) % 7
  return <div className="calendar" role="list">{Array.from({ length: lead }, (_, i) => <span key={i} aria-hidden />)}{list.map((d) => {
    const stop = trip.stops.find((s) => s.id === d.stopId), items = d.entries.filter((e) => e.kind === 'item').length, moving = d.entries.some((e) => e.kind === 'flight' || e.kind === 'leg')
    return <button type="button" role="listitem" key={d.n} disabled={!stop} onClick={() => stop && set({ stopId: stop.id, day: d.stopDay ?? 0, panel: 'day' })}><span className="mono">{+d.date.slice(8)}</span><strong>{stop ? city(stop.cityId).name : t('In transit')}</strong><small>{items ? t('{n} activities', { n: items }) : moving ? t('Travel') : t('Free')}</small></button>
  })}</div>
}
