import { Luggage, Lock, LockOpen, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { bestScore, connections, demoFareCalendar, expired, rank, RANKINGS, totalMinutes, type Ranking } from '../../domain/providers.ts'
import { addDays, diffDays, local, span } from '../../domain/time.ts'
import { airportOf, flightSearchFor } from '../../domain/trip.ts'
import type { Cabin, FlightOffer, Trip } from '../../domain/types.ts'
import { airports, airportsNear, arriveZone, city, departZone } from '../../domain/world.ts'
import { api, commit, patch, run, say, searchOffers, set, useAtlas } from '../store.ts'
import { date, num, t, time } from '../i18n.ts'
import { Button, cls, Icon, Refine, safeUrl, SourceNote, Tag, useMoney } from '../ui.tsx'

const RANK: Record<Ranking, string> = { best: 'Best overall', cheapest: 'Cheapest', fastest: 'Fastest', fewest: 'Fewest connections', departure: 'Best departure time', arrival: 'Best arrival time' }

export function Flights({ trip }: { trip: Trip }) {
  const { offers, highlight, rates } = useAtlas(), { show, cur } = useMoney()
  const [by, setBy] = useState<Ranking>('best'), [stops, setStops] = useState(9), [bag, setBag] = useState(false), [hours, setHours] = useState(99), [noSelf, setNoSelf] = useState(false), [flex, setFlex] = useState(false), [line, setLine] = useState(''), [checking, setChecking] = useState(false)
  const q = useMemo(() => flightSearchFor(trip), [trip]), key = JSON.stringify(q), party = trip.travelers.length
  useEffect(() => { void searchOffers() }, [key])
  const all = offers?.key === key ? offers.offers : []
  // Filters work on the offers already received: they never start another search
  const list = rank(all, by, party).filter((o) => o.slices.every((s) => s.segments.length - 1 <= stops && s.minutes <= hours * 60) && (!bag || (o.bags ?? 0) > 0) && (!noSelf || !o.selfTransfer) && (!line || o.slices.some((s) => s.segments.some((g) => g.carrier === line))))
  const cheapest = all.length ? Math.min(...all.map((o) => o.price.amount)) : 0, fastest = all.length ? Math.min(...all.map(totalMinutes)) : 0
  const calendar = useMemo(() => (flex && q ? demoFareCalendar(q.slices[0].from, q.slices[0].to, addDays(trip.start, -10), 21) : []), [flex, q, trip.start])
  const back = useMemo(() => (flex && q?.slices[1] ? demoFareCalendar(q.slices[1].from, q.slices[1].to, addDays(q.slices[1].date, -5), 11).filter((c) => c.date > trip.start) : []), [flex, q, trip.start])
  const lines = [...new Set(all.flatMap((o) => o.slices.flatMap((s) => s.segments.map((g) => g.carrier))))].sort()
  if (!q) return <p className="empty">{t('This route does not need a flight.')}</p>
  const refresh = async () => {
    if (!trip.flight) return
    setChecking(true)
    try {
      const r = await api<{ offer: FlightOffer | null }>('flights/refresh', { offer: trip.flight, search: q })
      if (!r.offer) say('This offer is no longer available.', { bad: true })
      else { const changed = r.offer.price.amount !== trip.flight.price.amount; commit({ ...trip, flight: r.offer }); say(changed ? 'The price changed and your budget was updated.' : 'Still available at the same price.') }
    } catch (e) { say((e as Error).message, { bad: true }) } finally { setChecking(false) }
  }
  return <>
    <div className="row spread"><h2>{t('Flights')}</h2>{trip.flight && <span><Icon label={t('Check this price again')} disabled={checking} onClick={refresh}><RefreshCw size={16} className={checking ? 'turn' : ''} /></Icon><Icon label={trip.flightLocked ? t('Unlock the flight') : t('Lock the flight')} aria-pressed={trip.flightLocked} onClick={() => patch({ flightLocked: !trip.flightLocked })}>{trip.flightLocked ? <Lock size={16} /> : <LockOpen size={16} />}</Icon></span>}</div>
    <p className="hint">{q.slices.map((s) => `${s.from} → ${s.to}, ${date(s.date)}`).join('. ')}. {party === 1 ? t('1 traveller') : t('{n} travellers', { n: party })}</p>
    <Refine active={by !== 'best' || stops < 9 || bag || hours < 99 || noSelf || flex || !!line}>
    <div className="form">
      <label>{t('Sort by')}<select value={by} onChange={(e) => setBy(e.target.value as Ranking)}>{RANKINGS.map((r) => <option key={r} value={r}>{t(RANK[r])}</option>)}</select></label>
      <label>{t('Cabin')}<select value={trip.cabin} disabled={trip.flightLocked} onChange={(e) => run('updateTripConstraints', { cabin: e.target.value as Cabin })}><option value="economy">{t('Economy')}</option><option value="premium">{t('Premium economy')}</option><option value="business">{t('Business')}</option><option value="first">{t('First')}</option></select></label>
      <label>{t('Connections')}<select value={stops} onChange={(e) => setStops(+e.target.value)}><option value={9}>{t('Any')}</option><option value={1}>{t('1 or fewer')}</option><option value={0}>{t('Nonstop only')}</option></select></label>
      <label>{t('Each way under')}<select value={hours} onChange={(e) => setHours(+e.target.value)}><option value={99}>{t('Any duration')}</option>{[12, 18, 24, 30].map((h) => <option key={h} value={h}>{h} h</option>)}</select></label>
      <label>{t('Airline')}<select value={line} onChange={(e) => setLine(e.target.value)}><option value="">{t('Any')}</option>{lines.map((l) => <option key={l}>{l}</option>)}</select></label>
      <label>{t('Trip')}<select value={trip.returnHome ? 'round' : 'one'} disabled={trip.flightLocked} onChange={(e) => run('updateTripConstraints', { returnHome: e.target.value === 'round' })}><option value="round">{t('Round trip')}</option><option value="one">{t('One way')}</option></select></label>
      {[trip.originId, ...new Set([trip.stops[0].cityId, ...(trip.returnHome ? [trip.stops.at(-1)!.cityId] : [])])].map((id) => { const c = city(id), near = airportsNear(c); return near.length > 1 && <label key={id}>{t('Airport in {x}', { x: c.name })}<select value={airportOf(trip, id)} disabled={trip.flightLocked} onChange={(e) => run('updateTripConstraints', { airport: { cityId: id, code: e.target.value } })}>{near.map((a) => <option key={a.code} value={a.code}>{a.code}, {a.km} km</option>)}</select></label> })}
    </div>
    <div className="row"><label className="check"><input type="checkbox" checked={bag} onChange={(e) => setBag(e.target.checked)} />{t('With a checked bag')}</label><label className="check"><input type="checkbox" checked={noSelf} onChange={(e) => setNoSelf(e.target.checked)} />{t('No self-transfer')}</label><label className="check"><input type="checkbox" checked={flex} onChange={(e) => setFlex(e.target.checked)} />{t('Flexible dates')}</label></div>
    {flex && <><p className="hint"><Tag type="demo" /> {t('Lowest demonstration fare by day. Picking a day prices the whole trip again.')}</p>
      <Fares label={t('Leaving')} list={calendar} value={trip.start} disabled={trip.flightLocked} onPick={(start) => run('updateTripConstraints', { start })} />
      {!!back.length && <Fares label={t('Coming back')} list={back} value={q.slices[1].date} disabled={trip.flightLocked} onPick={(d) => run('updateTripConstraints', { days: diffDays(trip.start, d) + 1 })} />}</>}
    {by === 'best' && <p className="hint">{t('Best overall adds to the price, per traveller: $18 per travel hour, $45 per connection, $120 for a self-transfer and $35 when no bag is included.')}</p>}
    </Refine>
    {offers?.loading && <p className="loading" role="status">{t('Searching available flight offers')}</p>}
    {!!offers?.reports.length && <p className="hint">{t('Asked')}: {offers.reports.map((r) => `${r.provider} (${r.ok ? t('{n} offers', { n: r.offers }) : t(`failed: ${r.error}`)})`).join(', ')}</p>}
    {list.some((o) => o.selfTransfer) && <p className="hint">{t('Self-transfer: you change airline on your own. You may have to enter that country, collect your bags and check in again.')}</p>}
    {!offers?.loading && !list.length && <p className="empty">{all.length ? t('No offer passes these filters.') : t('No provider returned offers for this route.')}</p>}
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

function Fares({ label, list, value, disabled, onPick }: { label: string; list: { date: string; cents: number }[]; value: string; disabled: boolean; onPick: (date: string) => void }) {
  const { about } = useMoney(), low = Math.min(...list.map((c) => c.cents)), high = Math.max(...list.map((c) => c.cents)), today = new Date().toISOString().slice(0, 10)
  return <figure className="flex"><figcaption>{label}</figcaption><div>{list.map((c) => { const price = `${date(c.date)}, ${about({ amount: c.cents, currency: 'USD' })}`; return <button type="button" key={c.date} disabled={disabled || c.date < today} aria-pressed={c.date === value} title={price} aria-label={price} onClick={() => onPick(c.date)}><i style={{ height: `${16 + ((c.cents - low) / Math.max(1, high - low)) * 40}px` }} className={c.cents === low ? 'low' : ''} /><small>{+c.date.slice(8)}</small></button> })}</div></figure>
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
