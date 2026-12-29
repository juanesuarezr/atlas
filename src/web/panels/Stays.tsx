import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { distanceKm, inside } from '../../domain/geo.ts'
import { rooms } from '../../domain/budget.ts'
import { scoreStays } from '../../domain/optimize.ts'
import { demoStays, invented, standing } from '../../domain/providers.ts'
import { span } from '../../domain/time.ts'
import { times } from '../../domain/money.ts'
import { pickStay, stayTerms, stopSchedule, uid, type StopDates } from '../../domain/trip.ts'
import type { Money, StayOffer, Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { t } from '../i18n.ts'
import { api, patch, run, say, set, useAtlas } from '../store.ts'
import { theWorld } from '../world/View.tsx'
import { Outside, searchLinks, stars, useHotels } from './Market.tsx'
import { Button, cls, OwnPrice, Refine, safeUrl, Tabs, Tag, useMoney } from '../ui.tsx'

export function StopTabs({ trip }: { trip: Trip }) {
  const stopId = useAtlas((s) => s.stopId)
  return <Tabs label={t('City')} value={stopId ?? trip.stops[0]?.id ?? ''} options={trip.stops.map((s) => [s.id, city(s.cityId).name])} onChange={(id) => set({ stopId: id, day: 0, focusPlace: null })} />
}
type Filter = 'breakfast' | 'freeCancellation'
const FILTERS: [Filter, string][] = [['breakfast', 'Breakfast'], ['freeCancellation', 'Free cancellation']]

export function Stays({ trip }: { trip: Trip }) {
  const stopId = useAtlas((s) => s.stopId), stop = trip.stops.find((s) => s.id === stopId) ?? trip.stops[0]
  return stop ? <StaysIn key={stop.id} trip={trip} stop={stop} /> : <p className="empty">{t('Add a destination first.')}</p>
}

/** The planned place with the least distance to all the others: the area to look for a stay in. Null with fewer than three. */
function heart(trip: Trip, stopId: string) {
  const pts = trip.items.flatMap((i) => (i.stopId === stopId && i.lat !== undefined && i.lon !== undefined ? [{ title: i.title, lat: i.lat, lon: i.lon }] : [])), far = (p: (typeof pts)[number]) => pts.reduce((s, q) => s + distanceKm(p, q), 0)
  return pts.length < 3 ? null : pts.reduce((a, b) => (far(b) < far(a) ? b : a))
}

/** The real walking area around one point, on the map until it is hidden or the panel closes. */
function useReach() {
  const [area, setArea] = useState<{ id: string; within: (p: { lat: number; lon: number }) => boolean } | null>(null)
  useEffect(() => () => { void theWorld()?.setArea(null) }, [])
  const reach = async (id: string, at: { lat: number; lon: number }, look = true) => {
    if (area?.id === id) { setArea(null); void theWorld()?.setArea(null); return }
    try { const { geojson } = await api<{ geojson: GeoJSON.FeatureCollection }>('isochrone', { at: { lat: at.lat, lon: at.lon }, minutes: [10, 20] }); setArea({ id, within: (p) => geojson.features.some((f) => inside([p.lon, p.lat], f.geometry)) }); if (look) set({ front: 'map' }); void theWorld()?.setArea(geojson); theWorld()?.go({ center: [at.lon, at.lat], zoom: 13.2, pitch: 35 }) } catch (e) { say((e as Error).message, { bad: true }) }
  }
  return [area, reach] as const
}

function StaysIn({ trip, stop }: { trip: Trip; stop: Trip['stops'][number] }) {
  const sched = stopSchedule(trip).find((s) => s.stop.id === stop.id)!
  const hotels = useHotels({ cityId: stop.cityId, from: sched.arrive, nights: stop.nights, guests: trip.travelers.length, originId: trip.originId }), real = hotels?.stays.length ? hotels.stays : null
  const links = <Outside links={searchLinks(city(stop.cityId).name, sched.arrive, sched.depart, trip.travelers.length).sleep} note={t('Real prices for your dates')} />, top = <><h2>{t('Where should I stay?')}</h2><StopTabs trip={trip} /></>
  if (!hotels) return <>{top}{links}<p className="loading" role="status">{t('Looking for hotels on your dates')}</p></>
  return real ? <Hotels trip={trip} stop={stop} sched={sched} real={real}>{top}{links}</Hotels> : <>{top}<StayEstimate trip={trip} stop={stop} sched={sched} links={links} failed={!!hotels.error} /></>
}

/** Without a real provider there are no hotels to rank: the area that suits the plan, the way to real prices, and a place to write the one found. */
function StayEstimate({ trip, stop, sched, links, failed }: { trip: Trip; stop: Trip['stops'][number]; sched: StopDates; links: ReactNode; failed: boolean }) {
  const { show, about } = useMoney(), c = city(stop.cityId), near = heart(trip, stop.id), party = trip.travelers.length, mine = stop.stay && !invented(stop.stay) ? stop.stay : null, [area, reach] = useReach()
  const placed = trip.items.flatMap((i) => (i.stopId === stop.id && i.lat !== undefined && i.lon !== undefined ? [{ lat: i.lat, lon: i.lon }] : []))
  const put = (stay: StayOffer | null) => patch({ stops: trip.stops.map((x) => (x.id === stop.id ? { ...x, stay } : x)) })
  const save = (nightly: Money, name: string) => { put({ ...demoStays(c)[1], id: uid('own'), name, nightly, capacity: party, mandatoryFees: null, quoted: stayTerms(trip, sched), source: { provider: 'You', retrievedAt: new Date().toISOString(), dataType: 'user' } }); say('Saved. Your budget now uses this price.') }
  return <>
    {near && <div className="ask"><p>{t('Your plans in {x} are around {y}. Look for a place near there and you will move less.', { x: c.name, y: near.title })}</p>{area && <p>{t('{a} of your {b} plans are within a 20 minute walk.', { a: placed.filter(area.within).length, b: placed.length })} <Tag type="live" /></p>}<Button aria-pressed={!!area} onClick={() => void reach(near.title, near, false)}>{area ? t('Hide walking area') : t('20 min walk area')}</Button></div>}
    {links}
    {failed && <p className="hint">{t('Real hotels could not be loaded.')}</p>}
    {mine ? <div className="row spread own-price"><p><strong>{mine.name}</strong><small>{t('{x} a night', { x: show(mine.nightly) })}</small></p><Tag type={standing(mine, stayTerms(trip, sched))} />{mine.quoted && standing(mine, stayTerms(trip, sched)) === 'expired' && <Button onClick={() => put({ ...mine, quoted: stayTerms(trip, sched), source: { ...mine.source, retrievedAt: new Date().toISOString() } })}>{t('Same price')}</Button>}<Button disabled={stop.locked} onClick={() => put(pickStay(trip, stop.cityId))}>{t('Remove')}</Button></div>
      : !stop.locked && <><h3>{t('Already found it?')}</h3><OwnPrice key={stop.id} named={t('Name of the place')} label={party === 1 ? t('Price per night') : t('Price per night for all {n}', { n: party })} onSave={save} /></>}
    {!mine && <><h3>{t('Meanwhile, an estimate')}</h3><p className="hint">{t('What each level usually costs a night in {x}. They are not real places: they only fill the budget.', { x: c.name })}</p>
      <ul className="offers estimates">{demoStays(c).map((s) => { const on = stop.stay?.id === s.id, n = rooms(s, party); return <li key={s.id} className={cls(on && 'on')}><div className="row spread"><span><strong>{t(s.name)}</strong><small>{t('about {x} a night', { x: about(times(s.nightly, n)) })}{n > 1 && `, ${t('{n} rooms', { n })}`}</small></span><Button disabled={on || stop.locked} onClick={() => run('selectStay', { stopId: stop.id, stayId: s.id })}>{on ? t('In your plan') : t('Use')}</Button></div></li> })}</ul></>}
  </>
}

function Hotels({ trip, stop, sched, real, children }: { trip: Trip; stop: Trip['stops'][number]; sched: StopDates; real: StayOffer[]; children: ReactNode }) {
  const focusPlace = useAtlas((s) => s.focusPlace), { show } = useMoney()
  useEffect(() => { set({ hotels: { stopId: stop.id, list: real } }); return () => set({ hotels: null }) }, [real, stop.id])
  const [on, setOn] = useState<Filter[]>([]), [max, setMax] = useState(0), [sort, setSort] = useState<'fit' | 'price'>('fit'), [far, setFar] = useState(0)
  const [walks, setWalks] = useState<{ key: string; minutes: Record<string, number> } | null>(null), [busy, setBusy] = useState(false), [area, reach] = useReach()
  const scored = useMemo(() => scoreStays(trip, stop.id, real), [trip, stop, real])
  const c = city(stop.cityId), planned = trip.items.filter((i) => i.stopId === stop.id && i.lat !== undefined).length
  const usdc = (amount: number) => show({ amount, currency: 'USD' })
  const list = scored.filter(({ stay }) => on.every((f) => stay[f]) && (!max || stay.nightly.amount <= max * 100) && (!far || distanceKm(c, stay) <= far)).sort((a, b) => (sort === 'fit' ? a.adjustedCents - b.adjustedCents : a.stay.nightly.amount - b.stay.nightly.amount))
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
  return <>
    {children}
    <p className="hint">{planned ? t('Compared against your {n} planned places in {x}: total stay plus the local transport each location would need.', { n: planned, x: c.name }) : t('Add activities in {x} to compare locations against your real plan.', { x: c.name })}</p>
    {best && current && !invented(current.stay) && best.stay.id !== current.stay.id && <div className="ask"><p>{t('{a} works out {m} cheaper than {b} once transport is included.', { a: best.stay.name, m: usdc(current.adjustedCents - best.adjustedCents), b: current.stay.name })}{cheap.stay.id !== best.stay.id && ` ${t('{a} has the lowest rate, but moving around adds {m}.', { a: cheap.stay.name, m: usdc(cheap.mobilityCents) })}`}</p></div>}
    <Refine active={!!on.length || !!max || sort !== 'fit' || !!far}>
    <div className="form"><label>{t('Sort by')}<select value={sort} onChange={(e) => setSort(e.target.value as 'fit')}><option value="fit">{t('Total with transport')}</option><option value="price">{t('Nightly rate')}</option></select></label><label>{t('Distance to the centre')}<select value={far} onChange={(e) => setFar(+e.target.value)}><option value={0}>{t('Any')}</option>{[1, 2, 5].map((n) => <option key={n} value={n}>{t('Up to {n} km', { n })}</option>)}</select></label></div>
    <label className="slider">{t('Nightly limit')}: <output>{max ? usdc(max * 100) : t('None')}</output><input type="range" min={0} max={Math.ceil(Math.max(...scored.map((s) => s.stay.nightly.amount)) / 100)} value={max} onChange={(e) => setMax(+e.target.value)} /></label>
    <div className="chips">{FILTERS.map(([f, label]) => <button type="button" className="chip" key={f} aria-pressed={on.includes(f)} onClick={() => setOn(on.includes(f) ? on.filter((x) => x !== f) : [...on, f])}>{t(label)}</button>)}</div>
    </Refine>
    <p className="hint">{t('Prices from trivago for one room. City taxes may be paid at the hotel.')}</p>
    {!!planned && <Button disabled={busy || walks?.key === key} onClick={measure}>{busy ? t('Measuring walking routes') : walks?.key === key ? t('Walking times measured') : t('Measure real walking times')}</Button>}
    {!list.length && <p className="empty">{t('No place passes these filters.')}</p>}
    <ul className="offers">{list.map((s) => {
      const { stay } = s, mine = stop.stay?.id === stay.id, old = mine && standing(stop.stay!, stayTerms(trip, sched)) === 'expired', w = walks?.key === key ? walks.minutes[stay.id] : undefined
      return <li key={stay.id} id={`stay-${stay.id}`} className={cls(mine && 'on', focusPlace === stay.id && 'hover')} onMouseEnter={() => set({ focusPlace: stay.id })}>
        <div className="row spread"><strong>{stay.name}</strong><Tag type={stay.source.dataType} /></div>
        <small>{stars(stay)}{stay.near && `, ${t('near {x}', { x: stay.near })}`}</small>
        <dl className="cost"><div><dt>{t('{n} nights', { n: stop.nights })}{rooms(stay, trip.travelers.length) > 1 && `, ${t('{n} rooms', { n: rooms(stay, trip.travelers.length) })}`}</dt><dd className="mono">{usdc(s.stayCents)}</dd></div><div><dt>{t('Getting around')}</dt><dd className="mono">{usdc(s.mobilityCents)}</dd></div><div className="sum"><dt>{t('Together')}</dt><dd className="mono">{usdc(s.adjustedCents)}</dd></div></dl>
        <p className="facts">{planned ? t('About {x} of travel a day, {p}% of trips on foot.', { x: span(s.minutesPerDay), p: Math.round(s.walkShare * 100) }) : ''} {s.foodNearby > 0 && t('{n} of the listed restaurants within a short walk.', { n: s.foodNearby })} {t('{k} km to the airport.', { k: s.airportKm })} <Tag type="estimated" /></p>
        {w !== undefined && w >= 0 && <p className="facts">{t('Average real walk to your places: {x}', { x: span(w) })} <Tag type="live" /></p>}
        <div className="row"><Button kind={mine && !old ? 'quiet' : 'primary'} disabled={(mine && !old) || stop.locked} onClick={() => patch({ stops: trip.stops.map((x) => (x.id === stop.id ? { ...x, stay: { ...stay, quoted: stayTerms(trip, sched) } } : x)) })}>{old ? t('Use today\'s price') : mine ? t('Staying here') : t('Stay here')}</Button><Button aria-pressed={area?.id === stay.id} onClick={() => void reach(stay.id, stay)}>{area?.id === stay.id ? t('Hide walking area') : t('20 min walk area')}</Button>{safeUrl(stay.bookingUrl) && <a href={safeUrl(stay.bookingUrl)} target="_blank" rel="noopener noreferrer">{t('See on {x}', { x: stay.source.provider })}</a>}{mine && <Button onClick={() => patch({ stops: trip.stops.map((x) => (x.id === stop.id ? { ...x, stay: null } : x)) })}>{t('Remove')}</Button>}</div>
      </li>
    })}</ul>
  </>
}
