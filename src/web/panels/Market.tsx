import { ArrowLeft, Check, ExternalLink, Plus, Star } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { distanceKm } from '../../domain/geo.ts'
import { appeal } from '../../domain/optimize.ts'
import { addDays, span } from '../../domain/time.ts'
import { stopSchedule } from '../../domain/trip.ts'
import type { Choice, StayOffer } from '../../domain/types.ts'
import { city, cityPhoto, gateway, places, restaurants } from '../../domain/world.ts'
import type { Happening } from '../../server/events.ts'
import type { Tour } from '../../server/viator.ts'
import { articleUrl, useGuide, type GuideItem } from '../guide.ts'
import { country, date, month, num, t } from '../i18n.ts'
import { api, browse, choose, editDraft, inTrip, run, set, useAtlas, useTrip } from '../store.ts'
import { Button, cls, Tabs, Tag, useMoney } from '../ui.tsx'
import { theWorld } from '../world/View.tsx'
import { useForecast } from './Day.tsx'
import { Cart } from './Explore.tsx'
import { Ways } from './Ways.tsx'

type Tab = 'see' | 'tours' | 'eat' | 'sleep' | 'move'
type Links = [name: string, url: string][]

/** Real search pages of each site, filled in with the city and dates. Not offers, and not partners. */
export function searchLinks(place: string, from: string, to: string, adults: number): Record<'tours' | 'eat' | 'sleep', Links> {
  const q = encodeURIComponent(place), maps = (what: string): [string, string] => ['Google Maps', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${what} ${place}`)}`]
  return {
    tours: [maps(t('tour agencies in')), ['Viator', `https://www.viator.com/searchResults/all?text=${q}`], ['GetYourGuide', `https://www.getyourguide.com/s/?q=${q}`], ['Tripadvisor', `https://www.tripadvisor.com/Search?q=${encodeURIComponent(`tours ${place}`)}`]],
    eat: [maps(t('best restaurants in')), ['Tripadvisor', `https://www.tripadvisor.com/Search?q=${encodeURIComponent(`restaurants ${place}`)}`]],
    sleep: [['Booking.com', `https://www.booking.com/searchresults.html?ss=${q}&checkin=${from}&checkout=${to}&group_adults=${adults}&no_rooms=1`], ['Airbnb', `https://www.airbnb.com/s/${q}/homes?checkin=${from}&checkout=${to}&adults=${adults}`], ['Hostelworld', `https://www.hostelworld.com/st/hostels/?q=${q}`], maps(t('hotels in'))],
  }
}
/** Real flight searches of each site for one way, or there and back when `back` is given. */
export const flightLinks = (a: string, b: string, day: string, back?: string): Links => [['Google Flights', `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${a} to ${b} on ${day}${back ? ` through ${back}` : ''}`)}`], ['Skyscanner', `https://www.skyscanner.com/transport/flights/${a}/${b}/${[day, back].filter(Boolean).map((d) => d!.slice(2).replaceAll('-', '')).join('/')}/`], ['Kayak', `https://www.kayak.com/flights/${a}-${b}/${day}${back ? `/${back}` : ''}`]]
export const Outside = ({ links, note }: { links: Links; note: string }) => <aside className="outside"><p>{note}</p><div>{links.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}<ExternalLink size={13} aria-hidden /></a>)}</div></aside>

function useEvents(cityId: string, from: string, to: string, wanted: boolean) {
  const [r, setR] = useState<Happening[]>([])
  useEffect(() => { if (!wanted) return; const a = new AbortController(); api<{ events: Happening[] }>(`events?city=${encodeURIComponent(cityId)}&from=${from}&to=${to}`, undefined, a.signal).then((x) => setR(x.events)).catch(() => {}); return () => a.abort() }, [cityId, from, to, wanted])
  return r
}
function useTours(cityId: string, wanted: boolean) {
  const currency = useAtlas((s) => s.currency), lang = useAtlas((s) => s.lang), [r, setR] = useState<{ connected: boolean; tours: Tour[]; error?: string } | null>(null)
  useEffect(() => { if (!wanted) return; const a = new AbortController(); api<{ connected: boolean; tours: Tour[] }>(`tours?city=${encodeURIComponent(cityId)}&currency=${currency}&language=${lang}`, undefined, a.signal).then(setR).catch((e: Error) => { if (e.name !== 'AbortError') setR({ connected: false, tours: [], error: e.message }) }); return () => a.abort() }, [cityId, wanted, currency, lang])
  return r
}

export function useHotels(q: { cityId: string; from: string; nights: number; guests: number; originId: string }, wanted = true) {
  const lang = useAtlas((s) => s.lang), key = `stays?city=${encodeURIComponent(q.cityId)}&from=${q.from}&nights=${q.nights}&guests=${q.guests}&market=${city(q.originId).cc}&language=${lang}`, [r, setR] = useState<{ key: string; connected: boolean; stays: StayOffer[]; error?: string } | null>(null)
  useEffect(() => { if (!wanted) return; const a = new AbortController(); api<{ connected: boolean; stays: StayOffer[] }>(key, undefined, a.signal).then((x) => setR({ key, ...x })).catch((e: Error) => { if (e.name !== 'AbortError') setR({ key, connected: false, stays: [], error: e.message }) }); return () => a.abort() }, [key, wanted])
  return r?.key === key ? r : null
}
export const stars = (s: StayOffer) => [t('{n} stars', { n: s.comfort }), s.rating && `${num(s.rating)}/10${s.reviews ? ` (${num(s.reviews)})` : ''}`].filter(Boolean).join(', ')

export function Market({ cityId }: { cityId: string }) {
  const { request, status } = useAtlas(), trip = useTrip(), { show, about } = useMoney(), guide = useGuide(cityId), [tab, setTab] = useState<Tab>('see'), [cat, setCat] = useState('')
  const c = city(cityId), draft = request!, photo = cityPhoto(cityId), stop = inTrip(trip, cityId), inDraft = draft.cityIds.includes(cityId), rated = useTours(cityId, tab === 'tours')
  const update = (p: Partial<typeof draft>) => editDraft(p)
  const dates = stop && trip ? stopSchedule(trip).find((x) => x.stop.id === stop.id)! : null, from = dates?.arrive ?? draft.start, to = dates?.depart ?? addDays(from, c.nights), links = searchLinks(`${c.name}, ${country(c.cc)}`, from, to, draft.travelers)
  const shows = useEvents(cityId, from, to, tab === 'tours'), hotels = useHotels({ cityId, from, nights: dates?.nights || c.nights, guests: draft.travelers + draft.children, originId: draft.originId }, tab === 'sleep'), sky = useForecast(c.lat, c.lon)?.now, k = c.climate[+from.slice(5, 7) - 1]
  const see = useMemo(() => places.filter((p) => p.cityId === cityId).sort((a, b) => appeal(b, draft.interests) - appeal(a, draft.interests)), [cityId, draft.interests]), cats = [...new Set(see.map((p) => p.category))].sort()
  const eat = useMemo(() => restaurants.filter((r) => r.cityId === cityId).sort((a, b) => distanceKm(c, a) - distanceKm(c, b)), [cityId, c])
  const has = (title: string, placeId?: string) => (inDraft ? !!draft.picks?.some((p) => p.cityId === cityId && p.title === title) : !!trip?.items.some((i) => i.stopId === stop?.id && (placeId ? i.placeId === placeId : i.title === title)))
  const look = (p: { lat?: number; lon?: number }) => { if (p.lat === undefined || p.lon === undefined) return; set({ front: 'map' }); theWorld()?.go({ center: [p.lon, p.lat], zoom: 15, pitch: 50 }) }
  const note = guide && <p className="source">{t('Recommended by travellers on')} <a href={articleUrl(guide.title)} target="_blank" rel="noopener noreferrer">Wikivoyage</a> (CC BY-SA 4.0), {t('shortened')}. {t('Prices and hours can be old: confirm them.')}</p>
  const written = (l: GuideItem) => <Card key={l.id} title={l.name} text={l.text} meta={[l.price, l.hours].filter(Boolean).join('. ')} url={l.url ?? articleUrl(l.page)} site={!!l.url} on={has(l.name)} onLook={l.lat !== undefined ? () => look(l) : undefined}
    onAdd={l.type === 'sleep' ? undefined : () => choose({ cityId, title: l.name, lat: l.lat, lon: l.lon, url: l.url, minutes: l.tour ? 240 : l.type === 'eat' ? 75 : 90, category: l.type === 'eat' || l.type === 'drink' ? 'restaurant' : 'custom' } satisfies Choice)} />
  const of = (...types: GuideItem['type'][]) => guide?.items.filter((i) => types.includes(i.type)) ?? [], guided = of('do').filter((i) => i.tour), tours = guided.length ? guided : of('do')
  const arriving = [...new Set(inDraft ? draft.cityIds : trip && stop ? trip.stops.map((s) => s.cityId) : draft.cityIds)], before = arriving[arriving.indexOf(cityId) - 1] ?? (arriving.includes(cityId) ? undefined : arriving.at(-1)), a = gateway(city(draft.originId)).code, b = gateway(c).code

  return <div className="panel-body market">
    <Button kind="plain" className="back" onClick={browse}><ArrowLeft size={16} aria-hidden /> {t('Destinations')}</Button>
    {photo?.image && <figure className="cover"><img src={photo.image.url} alt={photo.name} /><figcaption>{photo.name}. <a href={photo.image.page} target="_blank" rel="noopener noreferrer">{photo.image.artist}, {photo.image.license}</a></figcaption></figure>}
    <header><h2>{c.name}</h2><p className="hint">{country(c.cc)}. {t('Usually {n} nights', { n: c.nights })}. {t('About {x} a day per person, stay included', { x: about({ amount: Math.round((c.nightly * 0.45 + c.food + c.transit) * 100), currency: 'USD' }) })} <Tag type="estimated" />{c.like && ` ${t('Costs borrowed from {x}.', { x: city(c.like).name })}`}{k && <><br />{t('Usually {a}° / {b}° in {m}, about {n} wet days', { m: month(from), a: Math.round(k.hi), b: Math.round(k.lo), n: k.wetDays })}{sky && `. ${t('Now {n}°', { n: Math.round(sky.temp) })}`}</>}</p></header>
    {stop && !inDraft ? <p className="good row"><Check size={16} aria-hidden /> {t('In {x}', { x: trip!.name })}</p> : <div className="row">
      <Button kind={inDraft ? 'quiet' : 'primary'} aria-pressed={inDraft} onClick={() => editDraft(inDraft ? { cityIds: draft.cityIds.filter((x) => x !== cityId), picks: draft.picks?.filter((p) => p.cityId !== cityId) } : { cityIds: [...draft.cityIds, cityId].slice(0, 9) })}>{inDraft ? <Check size={15} aria-hidden /> : <Plus size={15} aria-hidden />} {inDraft ? t('In your route') : t('Add to my route')}</Button>
      {trip && !inDraft && <Button onClick={() => run('addDestination', { cityId })}>{t('Add to {x}', { x: trip.name })}</Button>}</div>}

    <Tabs label={c.name} value={tab} options={[['see', t('What to do')], ['tours', t('Tours')], ['eat', t('Food')], ['sleep', t('Stays')], ['move', t('Getting there')]]} onChange={setTab} />
    {tab === 'see' && <>
      {cats.length > 3 && <div className="filters"><label><span className="sr">{t('Category')}</span><select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{t('All categories')}</option>{cats.map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></label></div>}
      <ul className="listing">{see.filter((p) => !cat || p.category === cat).map((p) => <Card key={p.id} title={p.name} image={p.image?.url} credit={p.image && `${p.image.artist}, ${p.image.license}`} text={p.description} meta={`${t(p.category)}, ${span(p.visitMinutes)}`} url={p.website ?? `https://www.wikidata.org/wiki/${p.id}`} site={!!p.website} on={has(p.name, p.id)} onLook={() => look(p)} onAdd={() => choose({ cityId, placeId: p.id, title: p.name, minutes: p.visitMinutes, category: p.category })} />)}{!cat && of('do').filter((i) => !i.tour && !see.some((p) => p.name === i.name)).map(written)}</ul>
      <p className="source">{t('Places: Wikidata (CC0), opening hours: OpenStreetMap (ODbL). Check hours before you go.')}</p>{note}
    </>}
    {tab === 'tours' && <>
      {!!shows.length && <><h3>{t('Events on your dates')}</h3><ul className="listing">{shows.map((x) => <Card key={x.id} title={x.title} image={x.image} meta={[date(x.date), x.time, x.venue].filter(Boolean).join(', ')} price={x.price && t('From {x}', { x: show(x.price) })} url={x.url} site on={has(x.title)} onAdd={() => choose({ cityId, title: x.title.slice(0, 160), url: x.url, lat: x.lat, lon: x.lon, minutes: 150, category: 'custom', cost: x.price })} />)}</ul><p className="source">{t('Tickets are sold by Ticketmaster.')}</p></>}
      <Outside links={links.tours} note={t('Compare the best rated agencies and tours')} />
      {rated?.connected && <><h3>{t('Rated by travellers on Viator')}</h3><ul className="listing">{rated.tours.map((x) => <Card key={x.id} title={x.title} image={x.image} text={x.text} rating={x.rating} reviews={x.reviews} price={x.price && t('From {x}', { x: show(x.price) })} meta={[x.minutes && span(x.minutes), x.freeCancellation && t('Free cancellation')].filter(Boolean).join(', ')} url={x.url} site on={has(x.title)} onAdd={() => choose({ cityId, title: x.title.slice(0, 160), url: x.url, minutes: Math.min(1440, x.minutes ?? 180), category: 'custom', cost: x.price })} />)}</ul></>}
      {rated?.error && <p className="hint">{t('Rated tours could not be loaded.')}</p>}
      {rated && !rated.connected && !rated.error && status && !status.public && <p className="hint">{t('Ratings and prices appear here once Viator is connected.')} <button type="button" className="link" onClick={() => set({ settings: true })}>{t('Connections')}</button></p>}
      {!!tours.length && <h3>{guided.length ? t('Tours and operators recommended by travellers') : t('Activities recommended by travellers')}</h3>}
      <ul className="listing">{tours.map(written)}</ul>{!!tours.length && note}
    </>}
    {tab === 'eat' && <>
      <Outside links={links.eat} note={t('See ratings and photos')} />
      <ul className="listing">{of('eat', 'drink').map(written)}</ul>{note}
      {!!eat.length && <h3>{t('More places to eat')}</h3>}
      <ul className="listing">{eat.map((r) => <Card key={r.id} title={r.name} meta={r.cuisine.map((x) => t(x.replaceAll('_', ' '))).join(', ')} text={r.hours} url={r.website} site on={has(r.name, r.id)} onLook={() => look(r)} onAdd={() => choose({ cityId, placeId: r.id, title: r.name, minutes: 75, category: 'restaurant' })} />)}</ul>
      <p className="source">{t('Restaurants: OpenStreetMap (ODbL). No ratings or table availability are available. Check before you go.')}</p>
    </>}
    {tab === 'sleep' && <>
      <Outside links={links.sleep} note={t('Real prices for your dates')} />
      {!hotels && <p className="loading" role="status">{t('Looking for hotels on your dates')}</p>}{hotels?.error && <p className="hint">{t('Real hotels could not be loaded.')}</p>}
      {!!hotels?.stays.length && <><h3>{t('Hotels on your dates')}</h3><ul className="listing">{hotels.stays.map((s) => <Card key={s.id} title={s.name} meta={[stars(s), s.breakfast && t('Breakfast'), s.freeCancellation && t('Free cancellation')].filter(Boolean).join(', ')} price={`${show(s.nightly)} ${t('a night')}`} url={s.bookingUrl} site on={false} onLook={() => look(s)} />)}</ul><p className="source">{t('Prices from trivago for one room. City taxes may be paid at the hotel.')}</p></>}
      <ul className="listing">{of('sleep').map(written)}</ul>{of('sleep').length ? note : guide !== undefined && <p className="empty">{t('No recommendations here yet. Use the links above.')}</p>}
    </>}
    {tab === 'move' && <>
      {a !== b && <Outside note={t('Real flights from {x}', { x: city(draft.originId).name })} links={flightLinks(a, b, from)} />}
      {before ? <><h3>{t('From {x}', { x: city(before).name })}</h3><Ways from={before} to={cityId} day={from} party={draft.travelers + draft.children} /></> : <p className="empty">{t('Add another city to your route to compare how to get here from it.')}</p>}
    </>}
    <Cart c={draft} update={update} />
  </div>
}

function Card({ title, text, meta, image, credit, price, rating, reviews, url, site, on, onAdd, onLook }: { title: string; text?: string; meta?: ReactNode; image?: string; credit?: string; price?: string; rating?: number; reviews?: number; url?: string; site?: boolean; on: boolean; onAdd?: () => void; onLook?: () => void }) {
  return <li className={cls(on && 'on')}>
    {image && <img src={image} alt="" title={credit} loading="lazy" />}
    <div>{onLook ? <button type="button" className="title" onClick={onLook}>{title}</button> : <span className="title">{title}</span>}
      {rating !== undefined && <span className="rating"><Star size={13} aria-hidden /> {num(Math.round(rating * 10) / 10)} <small>({num(reviews ?? 0)})</small></span>}
      {meta && <small>{meta}</small>}{text && <p>{text}</p>}{price && <span className="price">{price}</span>}
      {url && <a href={url} target="_blank" rel="noopener noreferrer">{site ? t('Website') : t('More about it')}</a>}</div>
    {onAdd && <Button kind={on ? 'quiet' : 'icon'} className="add" aria-pressed={on} aria-label={on ? t('{x} is in your plan', { x: title }) : t('Add {x}', { x: title })} onClick={onAdd}>{on ? <Check size={17} /> : <Plus size={18} />}</Button>}
  </li>
}
