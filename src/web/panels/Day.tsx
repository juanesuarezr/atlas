import { ArrowDown, ArrowUp, Bike, Copy, Footprints, Route, Sparkles, Trash2, TramFront } from 'lucide-react'
import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { distanceKm, sun, type LngLat } from '../../domain/geo.ts'
import { major } from '../../domain/money.ts'
import { appeal } from '../../domain/optimize.ts'
import { addDays, clock, openOn, span, weekday, zonedToUtc } from '../../domain/time.ts'
import { conflicts, dayItems, drierDay, hops, itemFrom, patchItem, stopSchedule, uid } from '../../domain/trip.ts'
import type { Item, Place, Restaurant, Trip } from '../../domain/types.ts'
import { isSpot, placeById, places, restaurantById, restaurants } from '../../domain/world.ts'
import type { Forecast } from '../../server/open.ts'
import type { Departures } from '../../server/transit.ts'
import { date, t, time } from '../i18n.ts'
import { api, commit, patch, run, say, set, useAtlas, visit } from '../store.ts'
import { theWorld } from '../world/View.tsx'
import { Button, cls, Icon, safeUrl, Stepper, Tabs, Tag, useMoney } from '../ui.tsx'
import { Files } from './Files.tsx'
import { Conflicts, Lockable } from './Plan.tsx'
import { Credit, Rides } from './Ways.tsx'
import { StopTabs } from './Stays.tsx'

const toMin = (v: string) => +v.slice(0, 2) * 60 + +v.slice(3, 5)
export function useForecast(lat?: number, lon?: number) {
  const [f, setF] = useState<Forecast | null>(null)
  useEffect(() => { setF(null); if (lat === undefined || lon === undefined) return; const a = new AbortController(); api<Forecast>(`weather?lat=${lat}&lon=${lon}`, undefined, a.signal).then(setF).catch(() => {}); return () => a.abort() }, [lat, lon])
  return f
}

export function DayView({ trip }: { trip: Trip }) {
  const { stopId, day, focusPlace } = useAtlas()
  const sched = useMemo(() => stopSchedule(trip), [trip]), s = sched.find((x) => x.stop.id === stopId) ?? sched[0]
  const [open, setOpen] = useState<string | null>(null), [drag, setDrag] = useState<string | null>(null), [lines, setLines] = useState<{ id: string; found?: Departures } | null>(null), [routes, setRoutes] = useState<{ key: string; mode: 'pedestrian' | 'bicycle'; minutes: number[] } | null>(null)
  const forecast = useForecast(s?.city.lat, s?.city.lon)
  const list = s ? dayItems(trip, s.stop.id, day) : [], key = s ? `${s.stop.id}${day}${s.stop.stay?.id}${list.map((i) => i.id).join()}` : ''
  useEffect(() => { void theWorld()?.setLocal([]) }, [key])
  if (!s) return <p className="empty">{t('Add a destination first.')}</p>
  const iso = addDays(s.arrive, day), climate = s.city.climate[+iso.slice(5, 7) - 1], w = forecast?.days.find((d) => d.date === iso), light = sun(iso, s.city)
  const steps = hops(trip, s.stop.id).filter((h) => h.day === day), found = conflicts(trip).filter((c) => c.stopId === s.stop.id && c.day === day)
  const move = (i: Item, dir: -1 | 1) => run('moveActivity', { itemId: i.id, day, start: Math.max(0, Math.min(1439 - i.minutes, i.start + dir * 30)) })
  const drop = (e: DragEvent, target: Item) => {
    e.preventDefault()
    const from = list.findIndex((i) => i.id === drag), to = list.findIndex((i) => i.id === target.id)
    setDrag(null)
    if (from < 0 || from === to) return
    if (list[from].locked) return say('Unlock this activity before moving it.', { bad: true })
    const next = Math.min(1439 - list[from].minutes, to < from ? Math.max(0, target.start - list[from].minutes - 15) : target.start + target.minutes + 15)
    run('moveActivity', { itemId: list[from].id, day, start: next })
  }
  const walk = async (mode: 'pedestrian' | 'bicycle') => {
    const pts = [...(s.stop.stay ? [s.stop.stay] : []), ...list.filter((i) => i.lat !== undefined)] as { lat: number; lon: number }[]
    if (pts.length < 2) return
    try { const r = await api<{ legs: { minutes: number; path: LngLat[] }[] }>('route', { points: pts.slice(0, 12).map(({ lat, lon }) => ({ lat, lon })), mode }); void theWorld()?.setLocal(r.legs.map((l) => l.path)); setRoutes({ key, mode, minutes: r.legs.map((l) => l.minutes) }) } catch (e) { say((e as Error).message, { bad: true }) }
  }
  const ride = async (i: Item, n: number) => {
    const from = n ? list[n - 1] : s.stop.stay, leave = n ? list[n - 1].start + list[n - 1].minutes : Math.max(0, i.start - 60)
    if (from?.lat === undefined || from.lon === undefined || i.lat === undefined || i.lon === undefined) return
    setLines({ id: i.id })
    try { const found = await api<Departures>('transit', { from: { lat: from.lat, lon: from.lon }, to: { lat: i.lat, lon: i.lon }, at: zonedToUtc(iso, leave, s.city.tz).toISOString() }); setLines({ id: i.id, found }); if (found.list[0]) void theWorld()?.setLocal([found.list[0].path]) } catch (e) { setLines(null); say((e as Error).message, { bad: true }) }
  }
  const rain = Array.from({ length: s.nights + 1 }, (_, d) => forecast?.days.find((x) => x.date === addDays(s.arrive, d))?.rain ?? null), dry = drierDay(trip, s.stop.id, day, rain)
  const hopTo = (id: string) => steps.find((h) => h.toId === id)
  return <>
    <StopTabs trip={trip} />
    <div className="days" role="group" aria-label={t('Day')}>{Array.from({ length: s.nights + 1 }, (_, d) => { const bad = conflicts(trip).some((c) => c.stopId === s.stop.id && c.day === d && c.severity === 'error'); return <button type="button" key={d} aria-pressed={d === day} className={cls(bad && 'bad')} onClick={() => set({ day: d, focusPlace: null })}><span className="mono">{+addDays(s.arrive, d).slice(8)}</span>{' '}<small>{date(addDays(s.arrive, d)).split(/[ ,]/)[0]}</small>{bad && <span className="sr">, {t('has conflicts')}</span>}</button> })}</div>
    <p className="hint sky">{w ? <>{Math.round(w.hi)}° / {Math.round(w.lo)}°{w.rain !== null && `, ${t('{n}% chance of rain', { n: w.rain })}`} <Tag type="live" /></> : climate ? <>{t('Usually {a}° / {b}° this month, about {n} wet days', { a: Math.round(climate.hi), b: Math.round(climate.lo), n: climate.wetDays })} <span className="tag cached">{t('Average 2023 to 2025')}</span></> : t('No climate data')}{light.rise && light.set && <>. {t('Sun {a} to {b}', { a: time(light.rise.toISOString(), s.city.tz), b: time(light.set.toISOString(), s.city.tz) })}</>}</p>
    {dry !== null && <div className="ask row spread"><p>{t('Rain is likely ({n}%). {d} looks drier ({m}%).', { n: rain[day]!, d: date(addDays(s.arrive, dry)), m: rain[dry]! })}</p><Button onClick={() => { run('swapDays', { stopId: s.stop.id, a: day, b: dry }); set({ day: dry }) }}>{t('Swap the two days')}</Button></div>}
    <Conflicts list={found} />
    {day === 0 && <p className="edge">{t('From {x}: arrived and through the transfer', { x: clock(s.from) })}</p>}
    {!list.length && <p className="empty">{t('Nothing planned. Fill the day or pick places below.')}</p>}
    <ol className="timeline">{list.map((i, n) => {
      const h = hopTo(i.id), real = routes?.key === key && s.stop.stay ? routes.minutes[n] : undefined, known = i.placeId ? (placeById.get(i.placeId)?.hours ?? restaurantById.get(i.placeId)?.hours) : undefined
      const slots = openOn(known, weekday(iso))
      return <li key={i.id} className={cls(drag === i.id && 'dragging', focusPlace === i.id && 'hover')} draggable={!i.locked} onDragStart={() => setDrag(i.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, i)}>
        {h && <p className="hop">{real && routes?.mode === 'bicycle' ? <Bike size={13} aria-hidden /> : real || h.mode === 'walk' ? <Footprints size={13} aria-hidden /> : <TramFront size={13} aria-hidden />}{real ? t(routes?.mode === 'bicycle' ? '{x} by bike, measured' : '{x} on foot, measured', { x: span(real) }) : `${span(h.minutes)} ${h.mode === 'walk' ? t('on foot, approx.') : t('by transit, approx.')}`}{h.mode !== 'walk' && !real && <button type="button" className="link" onClick={() => void ride(i, n)}>{t('See lines')}</button>}</p>}
        {lines?.id === i.id && <div className="lines-box">{lines.found ? lines.found.list.length ? <><Rides d={lines.found.list[0]} from={s.city.tz} to={s.city.tz} />{lines.found.shifted && <small>{t('The timetable for {d} is not published yet. These are from {n}, the same day of the week.', { d: date(iso), n: date(lines.found.shifted) })}</small>}<Credit /></> : <small>{t('No operator publishes open timetables for this trip. Check locally.')}</small> : <small className="loading">{t('Asking for timetables')}</small>}</div>}
        <div className="item"><button type="button" className="item-main" aria-expanded={open === i.id} onClick={() => { setOpen(open === i.id ? null : i.id); set({ focusPlace: i.id }); if (i.lat !== undefined && i.lon !== undefined) theWorld()?.go({ center: [i.lon, i.lat], zoom: 15.2, pitch: 55 }) }}><time className="mono">{clock(i.start)}</time><span><strong>{i.title}</strong><small>{t(i.category)}, {span(i.minutes)}{i.status === 'confirmed' && `, ${t('confirmed')}`}{i.optional && `, ${t('optional')}`}. {slots ? (slots.length ? t('Open {x}', { x: slots.map(([a, b]) => `${clock(a)}-${clock(b)}`).join(', ') }) : t('Closed today')) : t('Hours unknown')}</small></span></button>
          <span className="tools"><Icon label={t('30 min earlier')} disabled={i.locked} onClick={() => move(i, -1)}><ArrowUp size={14} /></Icon><Icon label={t('30 min later')} disabled={i.locked} onClick={() => move(i, 1)}><ArrowDown size={14} /></Icon><Lockable locked={i.locked} name={i.title} onToggle={() => run('lockActivity', { itemId: i.id, locked: !i.locked })} /></span></div>
        {open === i.id && <ItemEditor trip={trip} item={i} nights={s.nights} arrive={s.arrive} />}
      </li>
    })}</ol>
    {day === s.nights && s.until < 1440 && <p className="edge">{t('Leave by {x}', { x: clock(Math.max(0, s.until)) })}</p>}
    <div className="row">{isSpot(s.city.id) ? <Button kind="primary" onClick={() => visit(s.city.id)}><Sparkles size={15} aria-hidden /> {t('Choose from the guide of {x}', { x: s.city.name })}</Button> : <Button kind="primary" onClick={() => run('planDays', { stopId: s.stop.id })}><Sparkles size={15} aria-hidden /> {t('Fill free time')}</Button>}<Button disabled={list.length < 2} onClick={() => { const r = run('optimizeDay', { stopId: s.stop.id, day }) as { minutesSaved: number } | undefined; if (r) say(r.minutesSaved > 0 ? t('Reordered: {n} fewer minutes of travel', { n: r.minutesSaved }) : t('This day is already in the best order')) }}><Route size={15} aria-hidden /> {t('Best order')}</Button><Button disabled={!list.length} onClick={() => walk('pedestrian')}><Footprints size={15} aria-hidden /> {t('Real walking route')}</Button><Button disabled={!list.length} onClick={() => walk('bicycle')}><Bike size={15} aria-hidden /> {t('By bike')}</Button></div>
    <Finder key={s.stop.id} trip={trip} stopId={s.stop.id} day={day} />
  </>
}

function ItemEditor({ trip, item: i, nights, arrive }: { trip: Trip; item: Item; nights: number; arrive: string }) {
  const { cur, show, units } = useMoney(), place = i.placeId ? placeById.get(i.placeId) : undefined, food = i.placeId ? restaurantById.get(i.placeId) : undefined
  const edit = (p: Partial<Item>) => { try { commit(patchItem(trip, i.id, p)) } catch (e) { say((e as Error).message, { bad: true }) } }
  const site = safeUrl(i.url ?? place?.website ?? food?.website)
  return <div className="editor">
    {place?.image && <figure><img src={place.image.url} alt={place.name} loading="lazy" /><figcaption><a href={place.image.page} target="_blank" rel="noopener noreferrer">{place.image.artist}, {place.image.license}</a></figcaption></figure>}
    {place?.description && <p>{place.description}</p>}
    <fieldset disabled={i.locked} className="form">
      <label>{t('Starts')}<input type="time" step={300} value={clock(i.start)} onChange={(e) => e.target.value && edit({ start: toMin(e.target.value) })} /></label>
      <label>{t('Day')}<select value={i.day} onChange={(e) => edit({ day: +e.target.value })}>{Array.from({ length: nights + 1 }, (_, d) => <option key={d} value={d}>{date(addDays(arrive, d))}</option>)}</select></label>
      <div className="field"><span>{t('Duration')}</span><Stepper label={t('Duration')} value={i.minutes} min={15} max={720} unit="min" onChange={(n) => edit({ minutes: i.minutes + (n > i.minutes ? 15 : -15) })} /></div>
      <label>{t('Priority')}<select value={i.priority} onChange={(e) => edit({ priority: +e.target.value })}><option value={1}>{t('Must do')}</option><option value={2}>{t('Normal')}</option><option value={3}>{t('If there is time')}</option></select></label>
      <label>{t('Cost per person')} ({cur})<input key={cur} type="number" min="0" step="1" placeholder={i.costBasis === 'food' ? t('In food budget') : t('Unknown')} defaultValue={i.costBasis === 'user' && i.cost ? units(i.cost) : ''} onBlur={(e) => { if (e.target.value !== '') edit({ cost: major(+e.target.value, cur), costBasis: 'user' }) }} /></label>
      <label>{t('State')}<select value={i.status} onChange={(e) => edit({ status: e.target.value as Item['status'] })}><option value="planned">{t('Planned')}</option><option value="confirmed">{t('Confirmed by me')}</option></select></label>
      <label className="check"><input type="checkbox" checked={i.optional} onChange={(e) => edit({ optional: e.target.checked })} />{t('Optional')}</label>
    </fieldset>
    {i.costBasis === 'allowance' && i.cost && <p className="hint">{t('{m} per person is a planning allowance, not the ticket price.', { m: show(i.cost) })}</p>}
    <label className="notes">{t('Notes, links, booking references')}<textarea rows={2} maxLength={2000} defaultValue={i.notes} onBlur={(e) => e.target.value !== i.notes && edit({ notes: e.target.value })} /></label>
    <Files owner={i.id} />
    <div className="row">{site && <a href={site} target="_blank" rel="noopener noreferrer">{t('Official site')}</a>}{place && <a href={`https://www.wikidata.org/wiki/${place.id}`} target="_blank" rel="noopener noreferrer">Wikidata</a>}<Icon label={t('Duplicate')} onClick={() => patch({ items: [...trip.items, { ...i, id: uid('item'), locked: false, start: Math.min(1439 - i.minutes, i.start + i.minutes + 30) }] })}><Copy size={15} /></Icon><Icon label={t('Remove {x}', { x: i.title })} disabled={i.locked} onClick={() => run('removeActivity', { itemId: i.id })}><Trash2 size={15} /></Icon></div>
  </div>
}

function Finder({ trip, stopId, day }: { trip: Trip; stopId: string; day: number }) {
  const [tab, setTab] = useState<'see' | 'eat' | 'own'>(isSpot(trip.stops.find((s) => s.id === stopId)!.cityId) ? 'own' : 'see'), [cat, setCat] = useState(''), [diet, setDiet] = useState(''), [openNow, setOpenNow] = useState(false), [meal, setMeal] = useState(0), [title, setTitle] = useState('')
  const focus = useAtlas((s) => s.focusPlace), stop = trip.stops.find((s) => s.id === stopId)!, used = new Set(trip.items.map((i) => i.placeId)), sched = stopSchedule(trip).find((s) => s.stop.id === stopId)!, wd = weekday(addDays(sched.arrive, day))
  const see = places.filter((p) => p.cityId === stop.cityId && !used.has(p.id)), eat = restaurants.filter((r) => r.cityId === stop.cityId && !used.has(r.id))
  const cats = [...new Set(tab === 'see' ? see.map((p) => p.category) : eat.flatMap((r) => r.cuisine))].sort()
  const base = stop.stay ?? sched.city, isOpen = (p: Place | Restaurant) => { const h = openOn(p.hours, wd); return (!openNow || !!h?.length) && (!meal || tab !== 'eat' || !!h?.some(([a, b]) => a <= meal && b >= meal + 60)) }
  const found: (Place | Restaurant)[] = tab === 'see' ? see.filter((p) => (!cat || p.category === cat) && isOpen(p)).sort((a, b) => appeal(b, trip.interests) - appeal(a, trip.interests)) : eat.filter((r) => (!cat || r.cuisine.includes(cat)) && (!diet || r.diet.includes(diet)) && isOpen(r)).sort((a, b) => distanceKm(base, a) - distanceKm(base, b))
  const list = [...found.filter((p) => p.id === focus), ...found.filter((p) => p.id !== focus)].slice(0, 30)
  const own = () => { if (!title.trim()) return; patch({ items: [...trip.items, { ...itemFrom({ id: 'custom', cityId: stop.cityId, name: title.trim(), description: '', category: 'custom', visitMinutes: 60, lat: 0, lon: 0, rank: 1 }, stopId, day, 900), placeId: undefined, lat: undefined, lon: undefined, costBasis: 'unknown' }] }); setTitle('') }
  return <section className="finder" aria-label={t('Find places')}>
    {!isSpot(stop.cityId) && <Tabs label={t('Find places')} value={tab} options={[['see', t('Things to do')], ['eat', t('Food')], ['own', t('Your own')]]} onChange={(v) => { setTab(v); setCat(''); if (v === 'eat') set((s) => ({ layers: { ...s.layers, restaurants: true } })) }} />}
    {tab === 'own' ? <form className="row" onSubmit={(e) => { e.preventDefault(); own() }}><label className="grow"><span className="sr">{t('Activity name')}</span><input value={title} maxLength={160} placeholder={t('Rest, meet a friend, a booked tour')} onChange={(e) => setTitle(e.target.value)} /></label><Button kind="primary" type="submit" disabled={!title.trim()}>{t('Add at 15:00')}</Button></form> : <>
      <div className="row"><label className="inline"><span className="sr">{tab === 'see' ? t('Category') : t('Cuisine')}</span><select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{tab === 'see' ? t('All categories') : t('All cuisines')}</option>{cats.map((c) => <option key={c} value={c}>{t(c.replaceAll('_', ' '))}</option>)}</select></label>{tab === 'eat' && <label className="inline"><span className="sr">{t('Diet')}</span><select value={diet} onChange={(e) => setDiet(e.target.value)}><option value="">{t('Any diet')}</option>{['vegetarian', 'vegan', 'gluten_free', 'halal', 'kosher'].map((d) => <option key={d} value={d}>{t(d.replace('_', ' '))}</option>)}</select></label>}{tab === 'eat' && <label className="inline"><span className="sr">{t('Meal')}</span><select value={meal} onChange={(e) => setMeal(+e.target.value)}><option value={0}>{t('Any meal')}</option><option value={510}>{t('Breakfast')}</option><option value={780}>{t('Lunch')}</option><option value={1200}>{t('Dinner')}</option></select></label>}<label className="check"><input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} />{t('Known open that day')}</label></div>
      {!list.length && <p className="empty">{t('No places match. Clear a filter.')}</p>}
      <ul className="places">{list.map((p) => <li key={p.id} className={cls(p.id === focus && 'hover')}>{'image' in p && p.image && <img src={p.image.url} alt="" loading="lazy" />}<button type="button" className="item-main" onClick={() => { set({ focusPlace: p.id, front: 'map' }); theWorld()?.go({ center: [p.lon, p.lat], zoom: 15.2, pitch: 55 }) }}><span><strong>{p.name}</strong><small>{'cuisine' in p ? p.cuisine.map((x) => t(x.replaceAll('_', ' '))).join(', ') : t(p.category)}. {p.hours && openOn(p.hours, wd) ? (openOn(p.hours, wd)!.map(([a, b]) => `${clock(a)}-${clock(b)}`).join(', ') || t('Closed that day')) : t('Hours unknown')}</small></span></button><Button onClick={() => run('addActivity', { placeId: p.id, day })}>{t('Add')}</Button></li>)}</ul>
      <p className="source">{tab === 'see' ? t('Places: Wikidata (CC0), opening hours: OpenStreetMap (ODbL). Check hours before you go.') : t('Restaurants: OpenStreetMap (ODbL). No ratings or table availability are available. Check before you go.')}</p>
    </>}
  </section>
}
