import { useMemo } from 'react'
import { conflicts, days } from '../domain/trip.ts'
import type { Trip } from '../domain/types.ts'
import { city } from '../domain/world.ts'
import { date, t } from './i18n.ts'
import { set, useAtlas } from './store.ts'
import { cls } from './ui.tsx'

/** The trip as one continuous scale: every day is a tick, every city a stretch, every activity a mark. */
export function Ribbon({ trip }: { trip: Trip }) {
  const { stopId, day, panel, mode } = useAtlas(), list = useMemo(() => days(trip), [trip])
  const bad = useMemo(() => new Set(conflicts(trip).filter((c) => c.severity === 'error' && c.day !== undefined).map((c) => `${c.stopId}:${c.day}`)), [trip])
  if (!trip.stops.length) return null
  return <nav className="ribbon" aria-label={t('Trip timeline')}><ol style={{ gridTemplateColumns: `repeat(${list.length}, minmax(34px, 1fr))` }}>{list.map((d, i) => {
    const s = trip.stops.find((x) => x.id === d.stopId), first = s && list[i - 1]?.stopId !== s.id, on = s && s.id === stopId && d.stopDay === day && panel === 'day' && mode === 'plan', items = d.entries.filter((e) => e.kind === 'item'), moving = d.entries.some((e) => e.kind === 'flight' || e.kind === 'leg'), alert = bad.has(`${d.stopId}:${d.stopDay}`)
    return <li key={d.n} className={cls(s && 'in', first && 'first', moving && 'moving')}>{first && <span className="where">{city(s.cityId).name}</span>}<button type="button" disabled={!s} aria-current={on ? 'date' : undefined} aria-label={`${date(d.date)}, ${s ? city(s.cityId).name : t('In transit')}, ${t('{n} activities', { n: items.length })}${alert ? `, ${t('has conflicts')}` : ''}`} onClick={() => s && set({ stopId: s.id, day: d.stopDay ?? 0, mode: 'plan', panel: 'day', focusPlace: null })}><span className="marks" aria-hidden>{items.map((e) => <i key={e.id} style={{ left: `${(e.start / 1440) * 100}%`, width: `${Math.max(6, ((e.end - e.start) / 1440) * 100)}%` }} className={cls(e.item?.locked && 'locked')} />)}</span><span className={cls('mono n', alert && 'bad')}>{+d.date.slice(8)}</span></button></li>
  })}</ol></nav>
}
