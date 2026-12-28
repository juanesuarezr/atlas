import { useMemo } from 'react'
import { COUNTRIES, LINKS_CHECKED } from '../../../data/countries.ts'
import { major } from '../../domain/money.ts'
import { countryName } from '../../domain/planner.ts'
import { stopSchedule } from '../../domain/trip.ts'
import type { Trip } from '../../domain/types.ts'
import { airports } from '../../domain/world.ts'
import { date, t } from '../i18n.ts'
import { useAtlas } from '../store.ts'
import { useMoney } from '../ui.tsx'
import { Files } from './Files.tsx'

export function Prepare({ trip }: { trip: Trip }) {
  const sched = useMemo(() => stopSchedule(trip), [trip]), rates = useAtlas((s) => s.rates), { show, cur } = useMoney()
  const list = [...new Set(sched.map((s) => s.city.cc))]
  const transit = [...new Set((trip.flight?.slices ?? []).flatMap((s) => s.segments.slice(1).map((g) => airports[g.from]?.cc)).filter((c): c is string => !!c && !list.includes(c)))]
  const cold = sched.some((s) => (s.city.climate[+s.arrive.slice(5, 7) - 1]?.lo ?? 15) < 8), hot = sched.some((s) => (s.city.climate[+s.arrive.slice(5, 7) - 1]?.hi ?? 0) > 27), wet = sched.some((s) => (s.city.climate[+s.arrive.slice(5, 7) - 1]?.wetDays ?? 0) >= 9)
  const pack = [t('Adapters: types {x}', { x: [...new Set(list.flatMap((c) => COUNTRIES[c]?.plugs.split(', ') ?? []))].sort().join(', ') }), cold && t('Warm layers: some nights are usually below 8°'), hot && t('Light clothing and sun protection'), wet && t('Rain jacket or umbrella'), t('Copies of bookings, kept offline')].filter((x): x is string => !!x)
  return <>
    <h2>{t('Prepare')}</h2>
    <div className="ask"><p>{t('ATLAS does not know your nationality and does not evaluate visas, passport validity, health or insurance rules. Check the official pages below for your passport, dates and transit points.')}</p></div>
    {list.map((cc) => { const c = COUNTRIES[cc], rate = c && (c.currency === 'USD' ? 1 : rates.rates[c.currency]); return c ? <section key={cc} className="country"><h3>{t(countryName(cc))}</h3><dl>
      <div><dt>{t('Entry rules')}</dt><dd><a href={c.entry} target="_blank" rel="noopener noreferrer">{t('Official page')}</a></dd></div>
      <div><dt>{t('Emergency')}</dt><dd className="mono">{c.emergency.replace(/[a-z]+/g, (w) => t(w))}</dd></div>
      <div><dt>{t('Currency')}</dt><dd>{c.currency}{c.currency !== cur && rate ? `, 1 ${c.currency} = ${show(major(1, c.currency), true)}` : ''}</dd></div>
      <div><dt>{t('Power')}</dt><dd>{t('Type {x}', { x: c.plugs })}, {c.volts}</dd></div>
      <div><dt>{t('Languages')}</dt><dd>{c.languages.split(', ').map((l) => t(l)).join(', ')}</dd></div>
    </dl></section> : null })}
    {!!transit.length && <p>{t('You also connect through {x}. Some passports need a transit visa there.', { x: transit.map((c) => t(countryName(c))).join(', ') })}</p>}
    <h3>{t('Bookings and documents')}</h3>
    <Files owner={trip.id} />
    <h3>{t('Usual weather')}</h3>
    <ul className="lines">{sched.map((s) => { const k = s.city.climate[+s.arrive.slice(5, 7) - 1]; return <li key={s.stop.id}><span>{s.city.name}<small>{date(s.arrive)}</small></span><b>{k ? `${Math.round(k.hi)}° / ${Math.round(k.lo)}°, ${t('{n} wet days', { n: k.wetDays })}` : t('No climate data')}</b></li> })}</ul>
    <h3>{t('Suggested packing')}</h3>
    <ul className="plain">{pack.map((p) => <li key={p}>{p}</li>)}</ul>
    <p className="source">{t('Links reviewed on {d}. Some official sites refuse automated checks, so open them yourself. Climate: monthly averages 2023 to 2025, Open-Meteo archive, CC BY 4.0. Practical facts are general reference.', { d: date(LINKS_CHECKED, 'long') })}</p>
  </>
}
