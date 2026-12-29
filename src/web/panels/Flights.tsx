import { ChevronDown, Luggage, Lock, LockOpen, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { FlightSearch } from '../../domain/providers.ts'
import { bestScore, connections, expired, flightDates, guessedTimes, invented, rank, RANKINGS, totalMinutes, type Ranking } from '../../domain/providers.ts'
import { local, span } from '../../domain/time.ts'
import { airportOf, flightSearchFor, flightTerms, withOwnFlight, type OwnTimes } from '../../domain/trip.ts'
import type { Cabin, FlightOffer, Money, Trip } from '../../domain/types.ts'
import { airports, airportsNear, arriveZone, city, departZone } from '../../domain/world.ts'
import { api, commit, patch, run, say, searchOffers, set, useAtlas } from '../store.ts'
import { date, num, t, time } from '../i18n.ts'
import { Button, cls, Icon, OwnPrice, Refine, safeUrl, SourceNote, Tag, useMoney } from '../ui.tsx'
import { flightLinks, Outside } from './Market.tsx'

const RANK: Record<Ranking, string> = { best: 'Best overall', cheapest: 'Cheapest', fastest: 'Fastest', fewest: 'Fewest connections', departure: 'Best departure time', arrival: 'Best arrival time' }

/** Estimates are never precise to the minute. */
const rough = (minutes: number) => span(Math.round(minutes / 30) * 30)

export function Flights({ trip }: { trip: Trip }) {
  const { offers, highlight, rates } = useAtlas(), { show, about, cur } = useMoney()
  const [by, setBy] = useState<Ranking>('best'), [stops, setStops] = useState(9), [bag, setBag] = useState(false), [hours, setHours] = useState(99), [noSelf, setNoSelf] = useState(false), [line, setLine] = useState(''), [checking, setChecking] = useState(false)
  const q = useMemo(() => flightSearchFor(trip), [trip]), key = JSON.stringify(q), party = trip.travelers.length
  useEffect(() => { void searchOffers() }, [key])
  const all = offers?.key === key ? offers.offers : []
  // Filters work on the offers already received: they never start another search
  const list = rank(all, by, party).filter((o) => o.slices.every((s) => s.segments.length - 1 <= stops && s.minutes <= hours * 60) && (!bag || (o.bags ?? 0) > 0) && (!noSelf || !o.selfTransfer) && (!line || o.slices.some((s) => s.segments.some((g) => g.carrier === line))))
  const cheapest = all.length ? Math.min(...all.map((o) => o.price.amount)) : 0, fastest = all.length ? Math.min(...all.map(totalMinutes)) : 0
  const lines = [...new Set(all.flatMap((o) => o.slices.flatMap((s) => s.segments.map((g) => g.carrier))))].sort()
  if (!q) return <p className="empty">{t('This route does not need a flight.')}</p>
  const refresh = async () => {
    if (!trip.flight) return
    setChecking(true)
    try {
      const r = await api<{ offer: FlightOffer | null }>('flights/refresh', { offer: trip.flight, search: q })
      if (!r.offer) say('This offer is no longer available.', { bad: true })
      else { const changed = r.offer.price.amount !== trip.flight.price.amount; commit({ ...trip, flight: { ...r.offer, quoted: flightTerms(trip) } }); say(changed ? 'The price changed and your budget was updated.' : 'Still available at the same price.') }
    } catch (e) { say((e as Error).message, { bad: true }) } finally { setChecking(false) }
  }
  const settings = <>
      <label>{t('Cabin')}<select value={trip.cabin} disabled={trip.flightLocked} onChange={(e) => run('updateTripConstraints', { cabin: e.target.value as Cabin })}><option value="economy">{t('Economy')}</option><option value="premium">{t('Premium economy')}</option><option value="business">{t('Business')}</option><option value="first">{t('First')}</option></select></label>
      <label>{t('Trip')}<select value={trip.returnHome ? 'round' : 'one'} disabled={trip.flightLocked} onChange={(e) => run('updateTripConstraints', { returnHome: e.target.value === 'round' })}><option value="round">{t('Round trip')}</option><option value="one">{t('One way')}</option></select></label>
      {[trip.originId, ...new Set([trip.stops[0].cityId, ...(trip.returnHome ? [trip.stops.at(-1)!.cityId] : [])])].map((id) => { const c = city(id), near = airportsNear(c); return near.length > 1 && <label key={id}>{t('Airport in {x}', { x: c.name })}<select value={airportOf(trip, id)} disabled={trip.flightLocked} onChange={(e) => run('updateTripConstraints', { airport: { cityId: id, code: e.target.value } })}>{near.map((a) => <option key={a.code} value={a.code}>{a.code}, {a.km} km</option>)}</select></label> })}
  </>
  const own = trip.flight?.source.dataType === 'user', failed = offers?.key === key ? offers.reports.filter((r) => !r.ok) : []
  const head = <>
    <div className="row spread"><h2>{t('Flights')}</h2>{trip.flight && <span>{!invented(trip.flight) && !own && <Icon label={t('Check this price again')} disabled={checking} onClick={refresh}><RefreshCw size={16} className={checking ? 'turn' : ''} /></Icon>}<Icon label={trip.flightLocked ? t('Unlock the flight') : t('Lock the flight')} aria-pressed={trip.flightLocked} onClick={() => patch({ flightLocked: !trip.flightLocked })}>{trip.flightLocked ? <Lock size={16} /> : <LockOpen size={16} />}</Icon></span>}</div>
    <p className="hint">{q.slices.map((s) => `${s.from} → ${s.to}, ${date(s.date)}`).join('. ')}. {party === 1 ? t('1 traveller') : t('{n} travellers', { n: party })}</p>
  </>
  if (offers?.loading) return <>{head}<p className="loading" role="status">{t('Searching available flight offers')}</p></>
  // Without a real provider there is nothing to compare: one honest estimate, the way to real prices, and a place to write the one found
  if (all.every(invented)) {
    const [go, back] = q.slices, round = back && back.from === go.to && back.to === go.from
    return <>
      {head}
      <Outside links={flightLinks(go.from, go.to, go.date, round ? back.date : undefined)} note={back && !round ? t('Real prices, {x}', { x: `${go.from} → ${go.to}` }) : t('Real prices for your dates')} />
      {back && !round && <Outside links={flightLinks(back.from, back.to, back.date)} note={t('Real prices, {x}', { x: `${back.from} → ${back.to}` })} />}
      {own ? <div className="row spread own-price"><p><strong>{t('Your price: {x}', { x: show(trip.flight!.price) })}</strong><small>{guessedTimes(trip.flight) ? t('The hours are still an estimate') : trip.flight!.slices.map((s) => { const a = s.segments[0], b = s.segments.at(-1)!; return `${a.from} ${date(local(a.depart, departZone(a)).date)} ${time(a.depart, departZone(a))} → ${b.to} ${time(b.arrive, arriveZone(b))}` }).join(', ')}</small></p><Button onClick={() => { patch({ flightLocked: false }); run('requoteFlights') }}>{t('Remove')}</Button></div>
        : <OwnFlight trip={trip} q={q} />}
      {!own && <><h3>{t('Meanwhile, an estimate')}</h3><p className="hint">{t('Calculated by ATLAS from the distance and the season. Nobody sells these: they only fill the budget and the calendar.')}</p>
        <ul className="offers estimates">{rank(all, 'fastest', party).map((o) => { const on = trip.flight?.id === o.id, n = Math.max(...o.slices.map((x) => x.segments.length - 1)); return <li key={o.id} className={cls(on && 'on')}><div className="row spread"><span><strong>{n ? t('Up to {n} connections each way', { n }) : t('Nonstop')}</strong><small>{round || !back ? t('about {x} each way', { x: rough(totalMinutes(o) / o.slices.length) }) : o.slices.map((x) => `${x.segments[0].from} → ${x.segments.at(-1)!.to} ${rough(x.minutes)}`).join(', ')}, {t('about {x}', { x: about(o.price) })}</small></span><Button disabled={on || trip.flightLocked} onClick={() => run('selectFlight', { offerId: o.id })}>{on ? t('In your plan') : t('Use')}</Button></div></li> })}</ul>
        {!all.length && <p className="empty">{t('No provider returned offers for this route.')}</p>}</>}
      <details className="more"><summary>{t('Cabin, airports and return')}</summary><div className="form">{settings}</div></details>
      {!!failed.length && <p className="hint">{t('Asked')}: {failed.map((r) => `${r.provider} (${t(`failed: ${r.error}`)})`).join(', ')}</p>}
    </>
  }
  return <>
    {head}
    <Refine active={by !== 'best' || stops < 9 || bag || hours < 99 || noSelf || !!line}>
    <div className="form">
      <label>{t('Sort by')}<select value={by} onChange={(e) => setBy(e.target.value as Ranking)}>{RANKINGS.map((r) => <option key={r} value={r}>{t(RANK[r])}</option>)}</select></label>
      {settings}
      <label>{t('Connections')}<select value={stops} onChange={(e) => setStops(+e.target.value)}><option value={9}>{t('Any')}</option><option value={1}>{t('1 or fewer')}</option><option value={0}>{t('Nonstop only')}</option></select></label>
      <label>{t('Each way under')}<select value={hours} onChange={(e) => setHours(+e.target.value)}><option value={99}>{t('Any duration')}</option>{[12, 18, 24, 30].map((h) => <option key={h} value={h}>{h} h</option>)}</select></label>
      <label>{t('Airline')}<select value={line} onChange={(e) => setLine(e.target.value)}><option value="">{t('Any')}</option>{lines.map((l) => <option key={l}>{l}</option>)}</select></label>
    </div>
    <div className="row"><label className="check"><input type="checkbox" checked={bag} onChange={(e) => setBag(e.target.checked)} />{t('With a checked bag')}</label><label className="check"><input type="checkbox" checked={noSelf} onChange={(e) => setNoSelf(e.target.checked)} />{t('No self-transfer')}</label></div>
    {by === 'best' && <p className="hint">{t('Best overall adds to the price, per traveller: $18 per travel hour, $45 per connection, $120 for a self-transfer and $35 when no bag is included.')}</p>}
    </Refine>
    {!!offers?.reports.length && <p className="hint">{t('Asked')}: {offers.reports.map((r) => `${r.provider} (${r.ok ? t('{n} offers', { n: r.offers }) : t(`failed: ${r.error}`)})`).join(', ')}</p>}
    {list.some((o) => o.selfTransfer) && <p className="hint">{t('Self-transfer: you change airline on your own. You may have to enter that country, collect your bags and check in again.')}</p>}
    {!list.length && <p className="empty">{all.length ? t('No offer passes these filters.') : t('No provider returned offers for this route.')}</p>}
    <ul className="offers">{list.map((o) => {
      const on = trip.flight?.id === o.id
      return <li key={o.id} className={cls(on && 'on', highlight === o.id && 'hover')} onMouseEnter={() => set({ highlight: o.id })} onMouseLeave={() => set({ highlight: null })}>
        <div className="row spread"><strong className="mono big">{show(o.price)}</strong><span className="badges">{o.price.amount === cheapest && <em>{t('Cheapest')}</em>}{totalMinutes(o) === fastest && <em>{t('Fastest')}</em>}{o.selfTransfer && <em className="bad">{t('Self-transfer')}</em>}<Tag type={o.source.dataType} /></span></div>
        <p>{[...new Set(o.slices.flatMap((s) => s.segments.map((g) => g.carrier)))].join(', ')}</p>
        {o.price.currency !== cur && <small>{t('Sold in {x}, converted at the {d} rate', { x: o.price.currency, d: rates.date })}</small>}
        {o.slices.map((s, i) => <Slice key={i} slice={s} />)}
        <p className="facts"><Luggage size={14} aria-hidden /> {o.bags === null ? t('Bag policy unknown') : o.bags ? t('{n} checked bag included', { n: o.bags }) : t('No checked bag')}. {o.refundable === null ? t('Refund rules unknown') : o.refundable ? t('Refundable') : t('Not refundable')}.{expired(o) && ` ${t('Expired')}`}{by === 'best' && ` ${t('Score {n}', { n: num(Math.round(bestScore(o, party))) })}`}</p>
        <div className="row spread"><Button kind={on ? 'quiet' : 'primary'} disabled={on || trip.flightLocked || expired(o)} onClick={() => run('selectFlight', { offerId: o.id })}>{on ? t('In your plan') : t('Use this flight')}</Button>{safeUrl(o.bookingUrl) ? <a href={safeUrl(o.bookingUrl)} target="_blank" rel="noopener noreferrer">{t('Book with {x}', { x: o.source.provider })}</a> : o.slices.some((s) => s.bookingUrl) ? <span className="tickets">{o.slices.map((s, i) => safeUrl(s.bookingUrl) && <a key={i} href={safeUrl(s.bookingUrl)} target="_blank" rel="noopener noreferrer">{t('Book {x}', { x: `${s.segments[0].from} → ${s.segments.at(-1)!.to}` })}</a>)}</span> : <small>{connections(o) ? '' : t('nonstop')}</small>}</div>
        <SourceNote source={o.source} />
      </li>
    })}</ul>
  </>
}

/** The price found elsewhere and, when the traveller has them, the real hours: they decide how much of the first and last day is free. */
function OwnFlight({ trip, q }: { trip: Trip; q: FlightSearch }) {
  const party = trip.travelers.length, [open, setOpen] = useState(false), [rows, setRows] = useState(() => q.slices.map((s, i) => ({ day: s.date, leaves: '', lands: trip.flight ? flightDates(trip.flight)[i]?.arrive.date ?? s.date : s.date, at: '', number: '' })))
  const put = (i: number, p: Partial<(typeof rows)[number]>) => setRows(rows.map((x, k) => (k === i ? { ...x, ...p } : x))), whole = rows.every((x) => x.day && x.leaves && x.lands && x.at)
  const times = rows.map((x): OwnTimes => ({ depart: `${x.day}T${x.leaves}`, arrive: `${x.lands}T${x.at}`, number: x.number }))
  const save = (price: Money) => { try { if (open && !whole) return say('Complete the hours of every flight, or close that section.', { bad: true }); commit(withOwnFlight(trip, price, open ? times : undefined)); say(open ? 'Saved. Your calendar and budget now use this flight.' : 'Saved. Your budget now uses this price.', { undo: true }) } catch (e) { say((e as Error).message, { bad: true }) } }
  const fold = <button key="fold" type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown size={15} aria-hidden /> {t('I know the hours')}</button>
  return <><h3>{t('Already found it?')}</h3>
    {open && fold}
    {open && q.slices.map((s, i) => <fieldset key={i} className="form hours"><legend>{s.from} → {s.to}</legend>
      <label>{t('Leaves')}<input type="date" value={rows[i].day} onChange={(e) => put(i, { day: e.target.value })} /></label><label>{t('Local time')}<input type="time" value={rows[i].leaves} onChange={(e) => put(i, { leaves: e.target.value })} /></label>
      <label>{t('Lands')}<input type="date" value={rows[i].lands} onChange={(e) => put(i, { lands: e.target.value })} /></label><label>{t('Local time there')}<input type="time" value={rows[i].at} onChange={(e) => put(i, { at: e.target.value })} /></label>
      <label>{t('Flight number (optional)')}<input maxLength={12} autoCapitalize="characters" autoComplete="off" onChange={(e) => put(i, { number: e.target.value.trim() })} /></label></fieldset>)}
    <OwnPrice label={party === 1 ? t('Total price') : t('Total price for all {n}', { n: party })} onSave={save} />
    {!open && fold}</>
}

function Slice({ slice }: { slice: FlightOffer['slices'][number] }) {
  const a = slice.segments[0], b = slice.segments.at(-1)!, za = departZone(a), zb = arriveZone(b)
  const extra = Math.round((Date.parse(local(b.arrive, zb).date) - Date.parse(local(a.depart, za).date)) / 864e5)
  return <details className="slice"><summary><span className="mono">{time(a.depart, za)} {a.from}</span><span className="track">{slice.segments.slice(1).map((g) => <i key={g.from + g.depart} title={g.from} />)}<small>{span(slice.minutes)}{slice.segments.length > 1 && `, ${slice.segments.slice(1).map((g) => g.from).join(' ')}`}</small></span><span className="mono">{time(b.arrive, zb)} {b.to}{extra > 0 && <sup>+{extra}</sup>}</span></summary>
    <ol>{slice.segments.map((g, i) => {
      const wait = i ? (Date.parse(g.depart) - Date.parse(slice.segments[i - 1].arrive)) / 6e4 : 0, night = wait >= 360
      return <li key={g.depart}>{!!wait && <p className={cls('wait', night && 'bad')}>{t('{x} in {a}', { x: span(wait), a: airports[g.from]?.name ?? g.from })}{night && `, ${t('long connection')}`}</p>}<p>{g.carrier}{g.number && ` ${g.number}`}{g.operating && g.operating !== g.carrier && ` (${t('operated by {x}', { x: g.operating })})`}</p><p className="mono">{date(local(g.depart, departZone(g)).date)} {time(g.depart, departZone(g))} {g.from} → {date(local(g.arrive, arriveZone(g)).date)} {time(g.arrive, arriveZone(g))} {g.to}</p></li>
    })}</ol><small>{t('Times are local to each airport.')}</small></details>
}
