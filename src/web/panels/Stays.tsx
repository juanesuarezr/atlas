import { useEffect, useMemo, useState } from 'react'
import { distanceKm } from '../../domain/geo.ts'
import { rooms } from '../../domain/budget.ts'
import { scoreStays } from '../../domain/optimize.ts'
import { demoStays } from '../../domain/providers.ts'
import { span } from '../../domain/time.ts'
import { stopSchedule } from '../../domain/trip.ts'
import { StayKind, type StayOffer, type Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { t } from '../i18n.ts'
import { api, patch, run, say, set, useAtlas } from '../store.ts'
import { theWorld } from '../world/View.tsx'
import { Outside, searchLinks, stars, useHotels } from './Market.tsx'
import { Button, cls, Refine, safeUrl, Tabs, Tag, useMoney } from '../ui.tsx'

export function StopTabs({ trip }: { trip: Trip }) {
  const stopId = useAtlas((s) => s.stopId)
  return <Tabs label={t('City')} value={stopId ?? trip.stops[0]?.id ?? ''} options={trip.stops.map((s) => [s.id, city(s.cityId).name])} onChange={(id) => set({ stopId: id, day: 0, focusPlace: null })} />
}
type Filter = 'privateBath' | 'breakfast' | 'kitchen' | 'stepFree' | 'freeCancellation'
const FILTERS: [Filter, string][] = [['privateBath', 'Private bathroom'], ['breakfast', 'Breakfast'], ['kitchen', 'Kitchen'], ['stepFree', 'Step-free'], ['freeCancellation', 'Free cancellation']]

export function Stays({ trip }: { trip: Trip }) {
  const stopId = useAtlas((s) => s.stopId), stop = trip.stops.find((s) => s.id === stopId) ?? trip.stops[0]
  return stop ? <StaysIn key={stop.id} trip={trip} stop={stop} /> : <p className="empty">{t('Add a destination first.')}</p>
}

function StaysIn({ trip, stop }: { trip: Trip; stop: Trip['stops'][number] }) {
  const focusPlace = useAtlas((s) => s.focusPlace), { show } = useMoney()
  const sched = stopSchedule(trip).find((s) => s.stop.id === stop.id)!
  const hotels = useHotels({ cityId: stop.cityId, from: sched.arrive, nights: stop.nights, guests: trip.travelers.length, originId: trip.originId }), real = hotels?.stays.length ? hotels.stays : null
  useEffect(() => { set({ hotels: real && { stopId: stop.id, list: real } }); return () => set({ hotels: null }) }, [real, stop.id])
  const [on, setOn] = useState<Filter[]>([]), [kind, setKind] = useState(''), [max, setMax] = useState(0), [sort, setSort] = useState<'fit' | 'price'>('fit'), [far, setFar] = useState(0)
  const [walks, setWalks] = useState<{ key: string; minutes: Record<string, number> } | null>(null), [busy, setBusy] = useState(false), [area, setArea] = useState<string | null>(null)
  const scored = useMemo(() => scoreStays(trip, stop.id, real ?? demoStays(city(stop.cityId))), [trip, stop, real])
  const c = city(stop.cityId), planned = trip.items.filter((i) => i.stopId === stop.id && i.lat !== undefined).length
  const usdc = (amount: number) => show({ amount, currency: 'USD' })
  const list = scored.filter(({ stay }) => on.every((f) => stay[f]) && (!kind || stay.kind === kind) && (!max || stay.nightly.amount <= max * 100) && (!far || distanceKm(c, stay) <= far)).sort((a, b) => (sort === 'fit' ? a.adjustedCents - b.adjustedCents : a.stay.nightly.amount - b.stay.nightly.amount))
  const best = scored[0], current = scored.find((s) => s.stay.id === stop.stay?.id), cheap = scored.toSorted((a, b) => a.stayCents - b.stayCents)[0]
  const key = `${stop.id}:${planned}`
  const measure = async () => {
    setBusy(true)
    try {
      const to = trip.items.filter((i) => i.stopId === stop.id && i.lat !== undefined).slice(0, 24).map((i) => ({ lat: i.lat!, lon: i.lon! })), from = scored.slice(0, 12)
      const r = await api<{ minutes: (number | null)[][] }>('matrix', { from: from.map(({ stay }) => ({ lat: stay.lat, lon: stay.lon })), to, mode: 'pedestrian' })
      setWalks({ key, minutes: Object.fromEntries(from.map((s, i) => { const m = r.minutes[i].filter((x): x is number => x !== null); return [s.stay.id, m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length) : -1] })) })
    } catch (e) { say((e as Error).message, { bad: true }) } finally { setBusy(false) }
  }
  const reach = async (s: StayOffer) => {
    if (area === s.id) { setArea(null); void theWorld()?.setArea(null); return }
    try { const r = await api<{ geojson: GeoJSON.FeatureCollection }>('isochrone', { at: { lat: s.lat, lon: s.lon }, minutes: [10, 20] }); setArea(s.id); set({ front: 'map' }); void theWorld()?.setArea(r.geojson); theWorld()?.go({ center: [s.lon, s.lat], zoom: 13.2, pitch: 35 }) } catch (e) { say((e as Error).message, { bad: true }) }
  }
  return <>
    <h2>{t('Where should I stay?')}</h2>
    <StopTabs trip={trip} />
    <p className="hint">{planned ? t('Compared against your {n} planned places in {x}: total stay plus the local transport each location would need.', { n: planned, x: c.name }) : t('Add activities in {x} to compare locations against your real plan.', { x: c.name })}</p>
    {best && current && best.stay.id !== current.stay.id && <div className="ask"><p>{t('{a} works out {m} cheaper than {b} once transport is included.', { a: best.stay.name, m: usdc(current.adjustedCents - best.adjustedCents), b: current.stay.name })}{cheap.stay.id !== best.stay.id && ` ${t('{a} has the lowest rate, but moving around adds {m}.', { a: cheap.stay.name, m: usdc(cheap.mobilityCents) })}`}</p></div>}
    <Outside links={searchLinks(c.name, sched.arrive, sched.depart, trip.travelers.length).sleep} note={t('Real prices for your dates')} />
    <Refine active={!!on.length || !!kind || !!max || sort !== 'fit' || !!far}>
    <div className="form">{!real && <label>{t('Type')}<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{t('Any')}</option>{StayKind.options.map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></label>}<label>{t('Sort by')}<select value={sort} onChange={(e) => setSort(e.target.value as 'fit')}><option value="fit">{t('Total with transport')}</option><option value="price">{t('Nightly rate')}</option></select></label><label>{t('Distance to the centre')}<select value={far} onChange={(e) => setFar(+e.target.value)}><option value={0}>{t('Any')}</option>{[1, 2, 5].map((n) => <option key={n} value={n}>{t('Up to {n} km', { n })}</option>)}</select></label></div>
    <label className="slider">{t('Nightly limit')}: <output>{max ? usdc(max * 100) : t('None')}</output><input type="range" min={0} max={Math.ceil(Math.max(...scored.map((s) => s.stay.nightly.amount)) / 100)} value={max} onChange={(e) => setMax(+e.target.value)} /></label>
    <div className="chips">{FILTERS.filter(([f]) => !real || f === 'breakfast' || f === 'freeCancellation').map(([f, label]) => <button type="button" className="chip" key={f} aria-pressed={on.includes(f)} onClick={() => setOn(on.includes(f) ? on.filter((x) => x !== f) : [...on, f])}>{t(label)}</button>)}</div>
    </Refine>
    <p className="hint">{real ? t('Prices from trivago for one room. City taxes may be paid at the hotel.') : hotels?.error ? t('Real hotels could not be loaded. These are demonstration places.') : t('Guest ratings are not shown: no review source is connected.')}</p>
    {!!planned && <Button disabled={busy || walks?.key === key} onClick={measure}>{busy ? t('Measuring walking routes') : walks?.key === key ? t('Walking times measured') : t('Measure real walking times')}</Button>}
    {!hotels && <p className="loading" role="status">{t('Looking for hotels on your dates')}</p>}
    {hotels && !list.length && <p className="empty">{t('No place passes these filters.')}</p>}
    <ul className="offers">{hotels && list.map((s) => {
      const { stay } = s, mine = stop.stay?.id === stay.id, w = walks?.key === key ? walks.minutes[stay.id] : undefined
      return <li key={stay.id} id={`stay-${stay.id}`} className={cls(mine && 'on', focusPlace === stay.id && 'hover')} onMouseEnter={() => set({ focusPlace: stay.id })}>
        <div className="row spread"><strong>{stay.name}</strong><Tag type={stay.source.dataType} /></div>
        <small>{real ? stars(stay) : `${t(stay.kind)}, ${t('comfort {n} of 5', { n: stay.comfort })}`}{stay.near && `, ${t('near {x}', { x: stay.near })}`}</small>
        <dl className="cost"><div><dt>{t('{n} nights', { n: stop.nights })}{rooms(stay, trip.travelers.length) > 1 && `, ${t('{n} rooms', { n: rooms(stay, trip.travelers.length) })}`}</dt><dd className="mono">{usdc(s.stayCents)}</dd></div><div><dt>{t('Getting around')}</dt><dd className="mono">{usdc(s.mobilityCents)}</dd></div><div className="sum"><dt>{t('Together')}</dt><dd className="mono">{usdc(s.adjustedCents)}</dd></div></dl>
        {s.unknownFees && !real && <p className="bad">{t('Local taxes and fees are unknown, so the real total is higher.')}</p>}
        <p className="facts">{planned ? t('About {x} of travel a day, {p}% of trips on foot.', { x: span(s.minutesPerDay), p: Math.round(s.walkShare * 100) }) : ''} {s.foodNearby > 0 && t('{n} of the listed restaurants within a short walk.', { n: s.foodNearby })} {t('{k} km to the airport.', { k: s.airportKm })} <Tag type="estimated" /></p>
        {w !== undefined && w >= 0 && <p className="facts">{t('Average real walk to your places: {x}', { x: span(w) })} <Tag type="live" /></p>}
        <div className="row"><Button kind={mine ? 'quiet' : 'primary'} disabled={mine || stop.locked} onClick={() => (real ? patch({ stops: trip.stops.map((x) => (x.id === stop.id ? { ...x, stay } : x)) }) : run('selectStay', { stopId: stop.id, stayId: stay.id }))}>{mine ? t('Staying here') : t('Stay here')}</Button><Button aria-pressed={area === stay.id} onClick={() => reach(stay)}>{area === stay.id ? t('Hide walking area') : t('20 min walk area')}</Button>{safeUrl(stay.bookingUrl) && <a href={safeUrl(stay.bookingUrl)} target="_blank" rel="noopener noreferrer">{t('See on {x}', { x: stay.source.provider })}</a>}{mine && <Button onClick={() => patch({ stops: trip.stops.map((x) => (x.id === stop.id ? { ...x, stay: null } : x)) })}>{t('Remove')}</Button>}</div>
      </li>
    })}</ul>
  </>
}
