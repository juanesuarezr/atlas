import { ArrowDown, ArrowUp, BedDouble, CalendarDays, ChevronDown, Compass, FileText, Lock, LockOpen, Plane, Trash2, TriangleAlert } from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import { conflicts, days, setLeg, stopSchedule, type Conflict } from '../../domain/trip.ts'
import type { CommandName } from '../../domain/commands.ts'
import { connections, totalMinutes } from '../../domain/providers.ts'
import { countryName } from '../../domain/planner.ts'
import { clock, span } from '../../domain/time.ts'
import type { Trip } from '../../domain/types.ts'
import { cities, city } from '../../domain/world.ts'
import { date, t } from '../i18n.ts'
import { commit, patch, run, set, useAtlas, visit } from '../store.ts'
import { Button, cls, Icon, Stepper, Tabs, Tag, Text, useMoney } from '../ui.tsx'
import { DayView } from './Day.tsx'
import { MODE_ICON, MODE_NAME } from './icons.ts'
import { Ways } from './Ways.tsx'
import { Flights } from './Flights.tsx'
import { Prepare } from './Prepare.tsx'
import { RoadView } from './Road.tsx'
import { Stays } from './Stays.tsx'

export function Conflicts({ list }: { list: Conflict[] }) {
  if (!list.length) return null
  return <ul className="conflicts" aria-label={t('Things to resolve')}>{list.map((c) => <li key={c.id} className={c.severity}><TriangleAlert size={15} aria-hidden /><p><Text m={c.msg} /></p>{c.fix && <Button onClick={() => run(c.fix!.command as CommandName, c.fix!.args)}><Text m={c.fix.label} /></Button>}</li>)}</ul>
}

export function Plan({ trip }: { trip: Trip }) {
  const panel = useAtlas((s) => s.panel)
  return (
    <div className="panel-body">
      <Tabs label={t('Trip sections')} value={panel} options={[['overview', t('Route')], ['flights', t('Flights')], ['stay', t('Stays')], ['day', t('Days')], ...(trip.road ? [['road', t('Road')] as ['road', string]] : []), ['prepare', t('Prepare')]]} onChange={(p) => set({ panel: p, focusPlace: null, ...((p === 'stay' || p === 'day') && !useAtlas.getState().stopId && trip.stops[0] ? { stopId: trip.stops[0].id, day: 0 } : {}), ...(p === 'overview' || p === 'flights' || p === 'road' ? { stopId: null } : {}) })} />
      {panel === 'overview' && <Overview trip={trip} />}
      {panel === 'flights' && <Flights trip={trip} />}
      {panel === 'stay' && <Stays trip={trip} />}
      {panel === 'day' && <DayView trip={trip} />}
      {panel === 'road' && trip.road && <RoadView trip={trip} />}
      {panel === 'prepare' && <Prepare trip={trip} />}
    </div>
  )
}

function Overview({ trip }: { trip: Trip }) {
  const { about } = useMoney(), [way, setWay] = useState<string | null>(null), [view, setView] = useState<'route' | 'calendar'>('route'), [drag, setDrag] = useState<string | null>(null)
  const sched = useMemo(() => stopSchedule(trip), [trip]), problems = useMemo(() => conflicts(trip), [trip])
  const drop = (e: DragEvent, to: number) => { e.preventDefault(); if (drag) run('moveDestination', { stopId: drag, position: to }); setDrag(null) }
  return <>
    <div className="row spread"><h2>{trip.name}</h2><Icon label={view === 'route' ? t('Calendar') : t('Route')} onClick={() => setView(view === 'route' ? 'calendar' : 'route')}>{view === 'route' ? <CalendarDays size={18} /> : <FileText size={18} />}</Icon></div>
    {trip.rationale && <p className="hint">{trip.rationale}</p>}
    <Conflicts list={problems.filter((c) => c.severity !== 'info').slice(0, 6)} />
    {view === 'calendar' ? <Calendar trip={trip} /> : <ol className="stops">
      {trip.flight && <li className="leg"><Plane size={15} aria-hidden /><button type="button" onClick={() => set({ panel: 'flights', stopId: null })}>{city(trip.originId).name} → {sched[0]?.city.name}, {connections(trip.flight) ? t('{n} connections in total', { n: connections(trip.flight) }) : t('nonstop')}, {about(trip.flight.price)}</button><Tag type={trip.flight.source.dataType} /></li>}
      {sched.map((s, i) => {
        const leg = trip.legs[i], L = leg && MODE_ICON[leg.mode], stop = s.stop, activities = trip.items.filter((x) => x.stopId === stop.id).length
        return [
          <li key={stop.id} className={cls('stop', drag === stop.id && 'dragging')} draggable={!stop.locked} onDragStart={(e) => { setDrag(stop.id); e.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, i)}>
            <button type="button" className="stop-name" onClick={() => set({ stopId: stop.id, day: 0, panel: 'day' })}><strong>{s.city.name}</strong><small>{t(countryName(s.city.cc))}. {date(s.arrive)} → {date(s.depart)}</small></button>
            <Stepper label={t('Nights in {x}', { x: s.city.name })} value={stop.nights} min={1} max={60} unit={t(stop.nights === 1 ? 'night' : 'nights')} onChange={(nights) => run('setNights', { stopId: stop.id, nights })} />
            <button type="button" className="stop-stay" onClick={() => set({ stopId: stop.id, panel: 'stay', focusPlace: null })}><BedDouble size={14} aria-hidden /> {stop.stay ? `${stop.stay.name}, ${about(stop.stay.nightly)}` : t('Choose a place to stay')}</button>
            <button type="button" className="stop-stay" onClick={() => set({ stopId: stop.id, day: 0, panel: 'day' })}><CalendarDays size={14} aria-hidden /> {t('{n} activities', { n: activities })}</button>
            <button type="button" className="stop-stay" onClick={() => visit(s.city.id)}><Compass size={14} aria-hidden /> {t('Tours, food and stays')}</button>
            <div className="tools">
              <Icon label={t('Move {x} earlier', { x: s.city.name })} disabled={!i} onClick={() => run('moveDestination', { stopId: stop.id, position: i - 1 })}><ArrowUp size={15} /></Icon>
              <Icon label={t('Move {x} later', { x: s.city.name })} disabled={i === sched.length - 1} onClick={() => run('moveDestination', { stopId: stop.id, position: i + 1 })}><ArrowDown size={15} /></Icon>
              <Lockable locked={stop.locked} name={s.city.name} onToggle={() => lockStop(trip, stop.id)} />
              <Icon label={t('Remove {x}', { x: s.city.name })} disabled={stop.locked} onClick={() => run('removeDestination', { stopId: stop.id })}><Trash2 size={15} /></Icon>
            </div>
          </li>,
          leg && L && <li key={`${stop.id}-leg`} className="leg"><button type="button" className="leg-bar" aria-expanded={way === stop.id} onClick={() => setWay(way === stop.id ? null : stop.id)}><L size={16} aria-hidden /><span><span className="sr">{t('How to get to {x}', { x: sched[i + 1].city.name })}: </span>{t(MODE_NAME[leg.mode])}, {span(leg.minutes)}, {about(leg.price)}{!leg.perPerson && ` ${t('per car')}`}{leg.note && leg.source.provider === 'Transitous' && <small>{clock(leg.departMin)}, {leg.note}</small>}</span><Tag type={leg.source.dataType} /><ChevronDown size={15} aria-hidden /></button>
            {way === stop.id && <Ways from={s.city.id} to={sched[i + 1].city.id} day={s.depart} party={trip.travelers.length} current={leg.source.provider === 'Transitous' ? undefined : leg.mode} locked={leg.locked} onPick={(l) => { if (l.source.provider === 'Transitous') commit(setLeg(trip, i, l)); else run('setTransport', { stopId: stop.id, mode: l.mode }); setWay(null) }} />}</li>,
        ]
      })}
      {trip.flight && trip.flight.slices.length > 1 && <li className="leg"><Plane size={15} aria-hidden /><button type="button" onClick={() => set({ panel: 'flights', stopId: null })}>{sched.at(-1)?.city.name} → {city(trip.originId).name}, {span(trip.flight.slices.at(-1)!.minutes)}</button></li>}
    </ol>}
    <label className="inline">{t('Add a destination')}<select value="" onChange={(e) => { if (e.target.value) run('addDestination', { cityId: e.target.value }) }}><option value="">{t('Choose a city')}</option>{cities.toSorted((a, b) => a.name.localeCompare(b.name)).filter((c) => c.id !== trip.originId || trip.road).map((c) => <option key={c.id} value={c.id}>{c.name}, {t(countryName(c.cc))}</option>)}</select></label>
    <div className="row"><Button kind="primary" onClick={() => set({ mode: 'compare' })}>{t('Optimize and compare')}</Button>{trip.flight && <span className="hint">{t('{x} of flights and connections', { x: span(totalMinutes(trip.flight)) })}</span>}</div>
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
