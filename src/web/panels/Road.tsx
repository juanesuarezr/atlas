import { useEffect, useState } from 'react'
import { digits, major } from '../../domain/money.ts'
import { span } from '../../domain/time.ts'
import type { LngLat } from '../../domain/geo.ts'
import type { Sight } from '../../server/along.ts'
import { conflicts } from '../../domain/trip.ts'
import type { Leg, Road, Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { num, t } from '../i18n.ts'
import { api, commit, patch, run, say, set, useAtlas, type LiveRoad } from '../store.ts'
import { legPath, roadKey, theWorld } from '../world/View.tsx'
import { Button, SourceNote, Stepper, Tag, useMoney } from '../ui.tsx'
import { Conflicts } from './Plan.tsx'

type Answer = { legs: Omit<LiveRoad, 'source' | 'elevation'>[]; elevation?: [number, number][]; source: LiveRoad['source'] }
export function RoadView({ trip }: { trip: Trip }) {
  const r = trip.road!, roads = useAtlas((s) => s.roads), { cur } = useMoney(), [busy, setBusy] = useState(false)
  const edit = (p: Partial<Road>) => patch({ road: { ...r, ...p } })
  const pairs = trip.legs.map((l, i) => ({ l, i, a: city(trip.stops[i].cityId), b: city(trip.stops[i + 1].cityId) })).filter((x) => x.l.mode === 'drive')
  const measure = async () => {
    setBusy(true)
    const found: Record<string, LiveRoad> = {}, legs: Leg[] = [...trip.legs]
    let failed = 0
    for (const { l, i, a, b } of pairs) {
      try {
        const x = await api<Answer>('route', { points: [a, b].map(({ lat, lon }) => ({ lat, lon })), mode: 'auto', avoidTolls: r.avoidTolls, avoidFerries: r.avoidFerries, profile: true })
        found[roadKey(a.id, b.id)] = { ...x.legs[0], elevation: x.elevation, source: x.source }
        legs[i] = { ...l, minutes: x.legs[0].minutes, km: x.legs[0].km, source: x.source, note: undefined }
      } catch { failed++ }
    }
    set((s) => ({ roads: { ...s.roads, ...found } }))
    if (Object.keys(found).length) commit({ ...trip, legs })
    setBusy(false)
    if (failed) say(t('{n} road segments could not be measured. Their figures stay as estimates.', { n: failed }), { bad: true })
  }
  const missing = pairs.some((p) => !roads[roadKey(p.a.id, p.b.id)])
  useEffect(() => { if (missing && trip.legs.some((l) => l.mode === 'drive' && l.source.dataType === 'estimated')) void measure() }, [trip.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const field = (key: 'fuelPrice' | 'rentalPerDay' | 'parkingPerNight', label: string) => <label>{label} ({r[key].currency})<input key={r[key].amount} type="number" min="0" step="0.01" defaultValue={r[key].amount / 10 ** digits(r[key].currency)} onBlur={(e) => +e.target.value >= 0 && edit({ [key]: major(+e.target.value, r[key].currency) })} /></label>
  const km = trip.legs.reduce((s, l) => s + l.km, 0), minutes = trip.legs.reduce((s, l) => s + l.minutes, 0)
  return <>
    <h2>{t('On the road')}</h2>
    <dl className="figures"><div><dt>{t('Distance')}</dt><dd className="mono">{num(Math.round(km))} km</dd></div><div><dt>{t('Driving')}</dt><dd className="mono">{span(minutes)}</dd></div><div><dt>{r.fuel === 'electric' ? t('Energy') : t('Fuel')}</dt><dd className="mono">{num(Math.round((km * r.per100km) / 100))} {r.fuel === 'electric' ? 'kWh' : 'L'}</dd></div></dl>
    <Conflicts list={conflicts(trip).filter((c) => /^(drive|ev)-/.test(c.id))} />
    <div className="form">
      <label>{t('Vehicle')}<select value={r.vehicle} onChange={(e) => edit({ vehicle: e.target.value as 'own' })}><option value="rental">{t('Rental')}</option><option value="own">{t('My own')}</option></select></label>
      <label>{t('Energy')}<select value={r.fuel} onChange={(e) => { const fuel = e.target.value as Road['fuel']; edit({ fuel, per100km: fuel === 'electric' ? 18 : fuel === 'diesel' ? 6 : 7, fuelPrice: major(fuel === 'electric' ? 0.6 : 1.9, 'USD'), rangeKm: fuel === 'electric' ? 380 : 600 }) }}><option value="petrol">{t('Petrol')}</option><option value="diesel">{t('Diesel')}</option><option value="electric">{t('Electric')}</option></select></label>
      <label>{r.fuel === 'electric' ? 'kWh / 100 km' : 'L / 100 km'}<input key={r.per100km} type="number" min="1" max="100" step="0.1" defaultValue={r.per100km} onBlur={(e) => edit({ per100km: +e.target.value })} /></label>
      {field('fuelPrice', r.fuel === 'electric' ? t('Price per kWh') : t('Price per litre'))}
      {r.fuel === 'electric' && <label>{t('Range')} (km)<input key={r.rangeKm} type="number" min="50" max="1500" defaultValue={r.rangeKm} onBlur={(e) => edit({ rangeKm: +e.target.value })} /></label>}
      {r.vehicle === 'rental' && field('rentalPerDay', t('Rental per day'))}
      {field('parkingPerNight', t('Parking per night'))}
      <div className="field"><span>{t('Longest drive in a day')}</span><Stepper label={t('Longest drive in a day')} value={r.maxDailyMinutes / 60} min={1} max={12} unit="h" onChange={(h) => edit({ maxDailyMinutes: Math.round(h) * 60 })} /></div>
    </div>
    <div className="row"><label className="check"><input type="checkbox" checked={r.avoidTolls} onChange={(e) => edit({ avoidTolls: e.target.checked })} />{t('Avoid tolls')}</label><label className="check"><input type="checkbox" checked={r.avoidFerries} onChange={(e) => edit({ avoidFerries: e.target.checked })} />{t('Avoid ferries')}</label></div>
    <Button kind="primary" disabled={busy || !pairs.length} onClick={measure}>{busy ? t('Measuring roads') : t('Measure real roads')}</Button>
    <ol className="roads">{pairs.map(({ l, i, a, b }) => { const live = roads[roadKey(a.id, b.id)], p = legPath(trip, i, roads); return <li key={i}><div className="row spread"><strong>{a.name} → {b.name}</strong><Tag type={l.source.dataType} /></div><small>{num(Math.round(l.km))} km, {span(l.minutes)}{live?.hasToll && `, ${t('has tolls')}`}{live?.hasFerry && `, ${t('includes a ferry')}`}{p.schematic && `. ${t('Shown dashed: road not measured yet')}`}</small>{live?.elevation && live.elevation.length > 4 && <Profile data={live.elevation} />}<Button onClick={() => theWorld()?.fit(p.path)}>{t('Show')}</Button>{live && <Sights path={live.path} cityId={b.id} electric={r.fuel === 'electric'} />}</li> })}</ol>
    {pairs[0] && <SourceNote source={pairs[0].l.source} />}
    <p className="hint">{t('Toll prices and vignettes are not connected, so they are never estimated.')} {cur !== 'USD' && t('Prices above are assumptions you can edit.')}</p>
  </>
}

/** Stops worth making on this stretch, in driving order. */
function Sights({ path, cityId, electric }: { path: LngLat[]; cityId: string; electric: boolean }) {
  const [list, setList] = useState<Sight[] | null>(null), [busy, setBusy] = useState(false)
  const look = async () => { setBusy(true); try { const n = Math.min(40, path.length), pick = Array.from({ length: n }, (_, i) => path[Math.round((i * (path.length - 1)) / (n - 1))]); setList(await api<Sight[]>('along', { path: pick, charging: electric })) } catch (e) { say((e as Error).message, { bad: true }) } finally { setBusy(false) } }
  if (!list) return <Button disabled={busy} onClick={look}>{busy ? t('Looking along the road') : electric ? t('Viewpoints, parks and chargers') : t('Viewpoints and parks on the way')}</Button>
  if (!list.length) return <p className="empty">{t('Nothing mapped beside this road.')}</p>
  return <><ul className="lines">{list.map((x) => <li key={x.id}><button type="button" onClick={() => { set({ front: 'map' }); theWorld()?.go({ center: [x.lon, x.lat], zoom: 13, pitch: 50 }) }}>{x.name || t('Charging station')}<small>{t(x.kind)}, {t('km {n}', { n: x.km })}</small></button>{x.kind !== 'charger' && <Button onClick={() => run('addChoice', { cityId, title: x.name, lat: x.lat, lon: x.lon, url: x.url, minutes: 30, category: 'viewpoint' })}>{t('Add')}</Button>}</li>)}</ul><p className="source">{t('© OpenStreetMap contributors (ODbL). Charger availability is not known.')}</p></>
}

function Profile({ data }: { data: [number, number][] }) {
  const max = Math.max(...data.map((d) => d[1])), min = Math.min(...data.map((d) => d[1])), end = data.at(-1)![0]
  const pts = data.map(([d, h]) => `${((d / end) * 300).toFixed(1)},${(56 - ((h - min) / Math.max(1, max - min)) * 48).toFixed(1)}`).join(' ')
  return <figure className="profile"><svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label={t('Elevation from {a} to {b} metres', { a: Math.round(min), b: Math.round(max) })}><polygon points={`0,60 ${pts} 300,60`} /><polyline points={pts} /></svg><figcaption>{t('Elevation from {a} to {b} metres', { a: num(Math.round(min)), b: num(Math.round(max)) })}</figcaption></figure>
}
