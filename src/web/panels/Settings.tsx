import { useEffect, useRef } from 'react'
import type { ProviderInfo } from '../../server/registry.ts'
import { ATTRIBUTION } from '../world/style.ts'
import { useLayers, theWorld } from '../world/View.tsx'
import { LAYERS, type LayerId } from '../../domain/commands.ts'
import { fromJson, toCsv, toGeoJson, toIcs, toJson } from '../../domain/export.ts'
import { budget } from '../../domain/budget.ts'
import { clock } from '../../domain/time.ts'
import { days } from '../../domain/trip.ts'
import type { Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { date, msg, num, t, type Lang } from '../i18n.ts'
import { add, aiName, duplicate, open, refreshStatus, remove, say, set, speak, useAtlas, useTrip } from '../store.ts'
import { Button, cls, CurrencyOptions, Dialog, download, priceNote, Tabs, Text, useMoney } from '../ui.tsx'

const STATUS: Record<ProviderInfo['status'], string> = { connected: 'Connected', demo: 'Estimates', 'not-configured': 'Not configured', 'requires-approval': 'Requires approval', unavailable: 'Unavailable' }
export function Settings() {
  const { status, offline, lang, quality, offers, currency } = useAtlas(), ai = useAtlas(aiName), fps = useRef<HTMLElement>(null)
  useEffect(() => { void refreshStatus() }, [])
  useEffect(() => {
    let id = 0, frames = 0, from = performance.now()
    const f = (now: number) => { frames++; if (now - from > 1000) { if (fps.current) fps.current.textContent = `${Math.round((frames * 1000) / (now - from))}`; frames = 0; from = now } id = requestAnimationFrame(f) }
    id = requestAnimationFrame(f); return () => cancelAnimationFrame(id)
  }, [])
  const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
  return <Dialog wide title={status?.public ? t('Settings') : t('Settings and connections')} onClose={() => set({ settings: false })}>
    <section className="form"><div className="field"><span>{t('Language')}</span><Tabs label={t('Language')} value={lang} options={[['en', 'English'], ['es', 'Español']]} onChange={(l: Lang) => void speak(l)} /></div><label>{t('Currency')}<select value={currency} onChange={(e) => set({ currency: e.target.value })}><CurrencyOptions /></select></label><div className="field"><span>{t('Map quality')}</span><Tabs label={t('Map quality')} value={quality} options={[['high', t('High')], ['low', t('Light')]]} onChange={(q) => set((s) => ({ quality: q, layers: { ...s.layers, terrain: q === 'high', buildings: q === 'high' } }))} /></div></section>
    <div className="row spread"><span>{ai ? t('You are talking to {x}.', { x: t(ai) }) : t('Simple planner, no AI.')}</span><Button onClick={() => set({ settings: false, connecting: true })}>{ai ? t('Change') : t('Connect an AI')}</Button></div>
    {!status?.public && <>
      <h3>{t('Connections')}</h3>
      {offline && <p className="bad">{t('The local service is not running. Planning still works with estimates.')}</p>}
      <p className="hint">{t('Keys live in the .env file on this computer and are never sent to the browser. Restart ATLAS after editing it.')}</p>
      <ul className="providers">{status?.providers.map((p) => <li key={p.id}><details><summary><strong>{p.name}</strong><span>{t(p.kind)}</span><em className={p.status}>{t(p.status === 'not-configured' && p.auth === 'None' ? 'Ready, not used yet' : STATUS[p.status])}</em></summary><p>{p.detail}{p.lastError && ` (${p.lastError})`}</p><dl>{([['Coverage', p.coverage], ['Access', p.auth], ['Limits', p.limits], ['Freshness', p.freshness], ['Attribution', p.attribution], ['Caching', p.caching], ...(p.env ? [['Variables', p.env]] : [])] as [string, string][]).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl>{p.docs.startsWith('http') && <a href={p.docs} target="_blank" rel="noopener noreferrer">{t('Documentation')}</a>}</details></li>)}</ul>
      <h3>{t('Diagnostics')}</h3>
      <dl className="figures"><div><dt>{t('Version')}</dt><dd className="mono">{status?.version ?? '-'}</dd></div><div><dt>{t('Frames per second')}</dt><dd className="mono"><span ref={fps}>-</span></dd></div><div><dt>{t('Memory')}</dt><dd className="mono">{memory ? `${Math.round(memory.usedJSHeapSize / 1e6)} MB` : '-'}</dd></div><div><dt>{t('Cached answers')}</dt><dd className="mono">{status?.cache.entries ?? '-'}</dd></div><div><dt>{t('Offers expiring')}</dt><dd className="mono">{offers?.offers.filter((o) => o.source.expiresAt).length ?? 0}</dd></div><div><dt>{t('Map zoom')}</dt><dd className="mono">{theWorld()?.map.getZoom().toFixed(1) ?? '-'}</dd></div></dl>
      <div className="scroll-x" tabIndex={0} role="region" aria-label={t('Diagnostics')}><table className="log"><thead><tr><th>{t('Time')}</th><th>{t('Provider')}</th><th>{t('Operation')}</th><th>ms</th><th>{t('Result')}</th><th>id</th></tr></thead><tbody>{status?.requests.slice(0, 14).map((r, i) => <tr key={i}><td className="mono">{r.at.slice(11, 19)}</td><td>{r.provider}</td><td>{r.op}</td><td className="mono">{num(r.ms)}</td><td className={cls(!r.ok && 'bad')}>{r.ok ? (r.cached ? t('cached') : 'ok') : r.error}</td><td className="mono">{r.id}</td></tr>)}</tbody></table></div>
      <Button onClick={() => void refreshStatus()}>{t('Refresh')}</Button>
    </>}
    <h3>{t('Data and licences')}</h3>
    <ul className="plain credits">{Object.values(ATTRIBUTION).map((a) => <li key={a} dangerouslySetInnerHTML={{ __html: a }} />)}<li>Wikidata (CC0), Wikimedia Commons ({t('credited per image')}), OurAirports ({t('public domain')}), Open-Meteo (CC BY 4.0), GeoNames (CC BY 4.0), Wikivoyage (CC BY-SA 4.0), Frankfurter</li></ul>
    <p className="hint">{t('Trips are saved only in this browser.')} <a href="/privacy.html" target="_blank">{t('Privacy and terms')}</a></p>
  </Dialog>
}

export function Trips({ onClose }: { onClose: () => void }) {
  const { trips, activeId, rates } = useAtlas(), trip = useTrip(), file = useRef<HTMLInputElement>(null)
  const slug = (trip?.name ?? 'trip').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const load = async (f?: File) => { if (!f) return; try { add(fromJson(await f.text())); set({ mode: 'plan' }); say('Trip imported as a new copy.'); onClose() } catch (e) { say((e as Error).message, { bad: true }) } }
  return <Dialog title={t('Your trips')} onClose={onClose}>
    <ul className="versions">{Object.values(trips).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((x) => <li key={x.id}><span>{x.name}{x.id === activeId && <small>{t('Open now')}</small>}</span><span className="row">{x.id !== activeId && <Button onClick={() => { open(x.id); set({ mode: 'plan' }); onClose() }}>{t('Open')}</Button>}<Button onClick={() => duplicate(x, `${x.name} (${t('copy')})`)}>{t('Duplicate')}</Button><Button onClick={() => { const text = toJson(x); remove(x.id); say(t('Trip deleted. A backup file was downloaded.')); download('atlas-deleted-trip.json', text, 'application/json') }}>{t('Delete')}</Button></span></li>)}</ul>
    <div className="row"><Button kind="primary" onClick={() => { set({ mode: 'explore', request: null, exploring: null, visiting: null, activeId: null, stopId: null, proposal: null }); onClose() }}>{t('Start a new trip')}</Button><Button onClick={() => file.current?.click()}>{t('Import a file')}</Button><input ref={file} type="file" accept="application/json,.json" hidden aria-label={t('Import a file')} onChange={(e) => { void load(e.target.files?.[0]); e.target.value = '' }} /></div>
    {trip && <><h3>{t('Export {x}', { x: trip.name })}</h3><div className="row"><Button onClick={() => download(`${slug}.json`, toJson(trip), 'application/json')}>ATLAS (JSON)</Button><Button onClick={() => download(`${slug}.ics`, toIcs(trip), 'text/calendar')}>{t('Calendar (ICS)')}</Button><Button onClick={() => download(`${slug}.csv`, '\ufeff' + toCsv(trip, rates, (m) => msg(m, String)), 'text/csv')}>{t('Expenses (CSV)')}</Button><Button onClick={() => download(`${slug}.geojson`, JSON.stringify(toGeoJson(trip)), 'application/geo+json')}>{t('Map (GeoJSON)')}</Button><Button onClick={() => { onClose(); setTimeout(print, 200) }}>{t('Print or save as PDF')}</Button></div></>}
  </Dialog>
}

const LAYER_INFO: Record<LayerId, [name: string, source: string, coverage: string, from: number]> = {
  airports: ['Airports', 'blue', 'OurAirports. Only airports used by ATLAS', 2], attractions: ['Attractions', 'places', 'Wikidata, in the cities of your trip', 9], stays: ['Stays', 'stays', 'The place you chose, or real hotels when connected', 9], restaurants: ['Restaurants', 'food', 'OpenStreetMap, sample per city', 9],
  terrain: ['Terrain', 'dem', 'Worldwide elevation, about 30 m', 7], buildings: ['3D buildings', 'osm', 'OpenStreetMap, varies by city', 13], transit: ['Rail lines', 'osm', 'OpenStreetMap tracks, no timetables', 6], night: ['Day and night', 'night', 'Calculated for this moment', 0], graticule: ['Coordinates', 'graticule', 'Every 15 degrees', 0], alternatives: ['Other flight options', 'blue', 'Schematic great circles', 0],
  rain: ['Rain now', 'rain', 'NASA satellite estimate, some hours old', 0], ferries: ['Ferry routes', 'osm', 'OpenStreetMap routes, no timetables', 5], cycling: ['Cycleways', 'osm', 'OpenStreetMap, varies by city', 11],
}
export function LayerPanel() {
  const layers = useAtlas((s) => s.layers), states = useLayers()
  return <div className="layers" role="group" aria-label={t('Map layers')}>{LAYERS.map((l) => { const [name, source, coverage, from] = LAYER_INFO[l], st = states[source]; return <label key={l} className="check"><input type="checkbox" checked={layers[l]} onChange={(e) => set({ layers: { ...layers, [l]: e.target.checked } })} /><span>{t(name)}<small>{t(coverage)}{from > 0 && `. ${t('From zoom {n}', { n: from })}`}{st === 'error' && <b className="bad"> {t('Could not load')}</b>}{st === 'loading' && ` ${t('Loading')}`}</small></span></label> })}
    <ul className="legend"><li><i className="l-sun" />{t('Your route')}</li><li><i className="l-sea" />{t('Alternatives')}</li><li><i className="l-dash" />{t('Schematic, not measured')}</li><li><i className="l-moss" />{t('Things to do')}</li></ul></div>
}

/** Only visible on paper: the whole itinerary, day by day. */
export function Printable({ trip }: { trip: Trip }) {
  const { show } = useMoney(), rates = useAtlas((s) => s.rates)
  return <article className="print" aria-hidden="true"><h1>{trip.name}</h1><p>{date(trip.start, 'long')}. {t('{x} estimated in total', { x: show(budget(trip, rates).total) })}. {priceNote(trip)}.</p>{days(trip).map((d) => { const s = trip.stops.find((x) => x.id === d.stopId); return <section key={d.n}><h2>{t('Day {n}', { n: d.n })}, {date(d.date)}{s && `, ${city(s.cityId).name}`}</h2><ul>{d.entries.map((e) => <li key={e.id}><b>{clock(e.start)}</b> <Text m={e.label} />{e.item?.notes && `. ${e.item.notes}`}</li>)}</ul></section> })}</article>
}
