import { useState } from 'react'
import { usd } from '../../domain/money.ts'
import { local, span, zonedToUtc } from '../../domain/time.ts'
import { adviseLegs, legOptions } from '../../domain/trip.ts'
import type { Leg, Mode } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import type { Departure, Departures } from '../../server/transit.ts'
import { date, t, time } from '../i18n.ts'
import { api, set } from '../store.ts'
import { Button, cls, safeUrl, Tag, Text, useMoney } from '../ui.tsx'
import { trackKey } from '../world/View.tsx'
import { MODE_ICON, MODE_NAME } from './icons.ts'

/** Every way between two cities with a reason for each, and real departures on request. */
export function Ways({ from, to, day, party, current, locked, onPick }: { from: string; to: string; day: string; party: number; current?: Mode; locked?: boolean; onPick?: (l: Leg) => void }) {
  const { about } = useMoney(), a = city(from), b = city(to), options = legOptions(from, to, day)
  const [found, setFound] = useState<Departures | null>(null), [state, setState] = useState<'idle' | 'busy' | string>('idle')
  const look = async () => {
    setState('busy')
    try { setFound(await api<Departures>('transit', { from: { lat: a.lat, lon: a.lon }, to: { lat: b.lat, lon: b.lon }, at: zonedToUtc(day, 480, a.tz).toISOString() })); setState('idle') } catch (e) { setState((e as Error).message) }
  }
  const pick = (d: Departure) => {
    const same = options.find((o) => o.mode === d.mode) ?? options.filter((o) => o.mode !== 'flight' && o.mode !== 'drive').sort((x, y) => x.price.amount - y.price.amount)[0], km = options[0]?.km ?? 0
    set((s) => ({ tracks: { ...s.tracks, [trackKey(from, to, d.mode)]: d.path } }))
    onPick?.({ mode: d.mode, minutes: d.minutes, km: same?.km ?? km, price: same?.price ?? usd(5 + km * 0.1), perPerson: true, transfers: d.transfers, departMin: local(d.depart, a.tz).minutes, locked: false, source: found!.source, note: d.rides.map((r) => `${r.name}${r.agency ? ` (${r.agency})` : ''}`).join(', ').slice(0, 300) })
  }
  return <div className="ways-box">
    <ul className="ways">{adviseLegs(options, party).map(({ leg, badges, why }) => { const L = MODE_ICON[leg.mode], on = leg.mode === current; return <li key={leg.mode} className={cls(on && 'on')}><L size={18} aria-hidden /><div><strong>{t(MODE_NAME[leg.mode])}, {span(leg.minutes)}</strong>{badges.map((x) => <em key={x}>{t(x)}</em>)}<small><Text m={why} /></small></div><span className="price">{about(leg.price)}<small>{leg.perPerson ? t('per person') : t('per car')}</small></span>{onPick && <Button disabled={on || locked} onClick={() => onPick(leg)}>{on ? t('Chosen') : t('Choose')}</Button>}</li> })}</ul>
    <p className="hint">{t('Times and fares are ATLAS estimates.')} <Tag type="estimated" /></p>
    {!found && <Button disabled={state === 'busy'} onClick={look}>{state === 'busy' ? t('Asking for timetables') : t('See real departures')}</Button>}
    {state !== 'idle' && state !== 'busy' && <p className="bad">{state}</p>}
    {found && (found.list.length ? <>
      <h3>{t('Real departures')}</h3>
      {found.shifted && <p className="hint">{t('The timetable for {d} is not published yet. These are from {n}, the same day of the week.', { d: date(day), n: date(found.shifted) })}</p>}
      <ul className="rides">{found.list.map((d) => { const L = MODE_ICON[d.mode]; return <li key={d.depart + d.arrive + d.transfers}><details><summary><L size={16} aria-hidden /><span className="mono">{time(d.depart, a.tz)} → {time(d.arrive, b.tz)}</span><small>{span(d.minutes)}, {d.transfers ? t('{n} changes', { n: d.transfers }) : t('direct')}</small></summary><Rides d={d} from={a.tz} to={b.tz} /></details>{onPick && <Button disabled={locked} onClick={() => pick(d)}>{t('Choose')}</Button>}</li> })}</ul>
      <Credit />
    </> : <p className="empty">{t('No operator publishes open timetables for this trip. Check locally.')}</p>)}
  </div>
}
export const Rides = ({ d, from, to }: { d: Departure; from: string; to: string }) => <ol className="ride-list">{d.rides.map((r) => <li key={r.depart + r.name}><span className="mono">{time(r.depart, from)}</span><span><strong>{r.name}</strong> {t('to {x}', { x: r.to })}<small>{r.from} → {r.until}, {time(r.arrive, to)}{r.agency && <>. {safeUrl(r.url) ? <a href={safeUrl(r.url)} target="_blank" rel="noopener noreferrer">{r.agency}</a> : r.agency}</>}</small></span></li>)}</ol>
export const Credit = () => <p className="source">{t('Timetables:')} <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">Transitous</a>. {t('Buy tickets with the operator.')}</p>
