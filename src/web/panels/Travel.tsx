import { useEffect, useMemo, useState } from 'react'
import { COUNTRIES } from '../../../data/countries.ts'
import { budget } from '../../domain/budget.ts'
import { hasPlace, invented } from '../../domain/providers.ts'
import { clock, local } from '../../domain/time.ts'
import { days, stopSchedule } from '../../domain/trip.ts'
import type { Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { date, t } from '../i18n.ts'
import { set, useAtlas } from '../store.ts'
import { Button, cls, Text, useMoney } from '../ui.tsx'
import { useForecast } from './Day.tsx'
import { Files } from './Files.tsx'

/** Everything here is computed from the saved trip, so it works with no connection. */
export function Travel({ trip }: { trip: Trip }) {
  const rates = useAtlas((s) => s.rates), { show, balance } = useMoney(), list = useMemo(() => days(trip), [trip]), sched = useMemo(() => stopSchedule(trip), [trip])
  const [now, setNow] = useState(() => new Date()), [online, setOnline] = useState(navigator.onLine)
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30_000), f = () => setOnline(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { clearInterval(id); removeEventListener('online', f); removeEventListener('offline', f) } }, [])
  // "Today" follows the clock of the city you are in, not the phone's home zone
  const here = sched.find((s) => { const d = local(now, s.city.tz).date; return d >= s.arrive && d <= s.depart })
  const tz = here?.city.tz ?? city(trip.originId).tz, clockNow = local(now, tz), index = list.findIndex((d) => d.date === clockNow.date), underway = index >= 0
  const [picked, setPicked] = useState<number | null>(null), day = list[picked ?? Math.max(0, index)], stop = trip.stops.find((s) => s.id === day?.stopId), c = stop && city(stop.cityId)
  const isToday = underway && (picked === null || picked === index), next = isToday ? day.entries.find((e) => e.end > clockNow.minutes) : day?.entries[0]
  const sky = useForecast(c?.lat, c?.lon), w = sky?.days.find((d) => d.date === day?.date), money = balance(budget(trip, rates), trip.budget), spot = next?.item ?? (next?.kind === 'checkin' && hasPlace(stop?.stay) ? stop?.stay : undefined)
  if (!day) return <div className="panel-body"><p className="empty">{t('Add dates and destinations to use travel mode.')}</p></div>
  return <div className="panel-body travel">
    <div className="row spread"><h2>{isToday ? t('Today') : underway ? date(day.date) : t('Before you go')}</h2><span className={cls('net', !online && 'bad')}>{online ? t('Saved on this device') : t('Offline: showing your saved plan')}</span></div>
    {!underway && <p className="hint">{day.date > clockNow.date ? t('Your trip starts on {d}. This is how each day will look.', { d: date(trip.start, 'long') }) : t('This trip has ended.')}</p>}
    <div className="row spread"><Button disabled={day.n === 1} onClick={() => setPicked(day.n - 2)}>{t('Previous day')}</Button><span className="mono">{t('Day {n} of {m}', { n: day.n, m: list.length })}</span><Button disabled={day.n === list.length} onClick={() => setPicked(day.n)}>{t('Next day')}</Button></div>
    {next ? <section className="next"><small>{isToday ? t('Next') : t('First up')}</small><strong><Text m={next.label} /></strong><time className="mono">{clock(next.start)}{next.end > next.start && next.end < 1440 && ` - ${clock(next.end)}`}</time>{next.item?.notes && <p>{next.item.notes}</p>}{spot && 'lat' in spot && spot.lat !== undefined && <a className="btn primary" href={`https://www.openstreetmap.org/directions?to=${spot.lat}%2C${spot.lon}`} target="_blank" rel="noopener noreferrer">{t('Directions')}</a>}</section> : <p className="empty">{t('Nothing else planned today.')}</p>}
    <dl className="figures"><div><dt>{c?.name ?? t('Home')}</dt><dd className="mono">{clock(local(now, c?.tz ?? tz).minutes)}</dd></div><div><dt>{t('Weather')}</dt><dd>{isToday && sky?.now ? `${t('Now {n}°', { n: Math.round(sky.now.temp) })}. ` : ''}{w ? `${Math.round(w.hi)}° / ${Math.round(w.lo)}°` : t('No forecast yet')}</dd></div><div><dt>{money.over ? t('Over budget by') : t('Budget left')}</dt><dd className={cls('mono', money.over && 'bad')}>{show(money.left)}</dd></div><div><dt>{t('Emergency')}</dt><dd className="mono">{c ? COUNTRIES[c.cc]?.emergency : '-'}</dd></div></dl>
    <ol className="agenda">{day.entries.map((e) => <li key={e.id} className={cls(isToday && e.end <= clockNow.minutes && 'past')}><time className="mono">{clock(e.start)}</time><span><Text m={e.label} />{e.item?.notes && <small>{e.item.notes}</small>}{e.item && <Files owner={e.item.id} canAdd={false} />}</span></li>)}</ol>
    {stop?.stay && <section><h3>{t('Your stay')}</h3>{invented(stop.stay) ? <Button onClick={() => set({ mode: 'plan', panel: 'stay', stopId: stop.id })}>{t('Choose a place to stay')}</Button> : <p>{stop.stay.name}{stop.stay.near && `, ${t('near {x}', { x: stop.stay.near })}`}</p>}</section>}
    <Files owner={trip.id} canAdd={false} />
    {stop && <Button onClick={() => set({ mode: 'plan', panel: 'day', stopId: stop.id, day: day.stopDay ?? 0 })}>{t('Edit this day')}</Button>}
  </div>
}
