import { ArrowLeft, ArrowRight, ChevronDown, Plane, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { convert, major, rounded } from '../../domain/money.ts'
import { plain, countryName, estimateRoute, explore, orderRoute, REGIONS, ROUTES, type Constraints } from '../../domain/planner.ts'
import { span } from '../../domain/time.ts'
import { adviseLegs, legOptions } from '../../domain/trip.ts'
import { INTERESTS, type Interest, type Money } from '../../domain/types.ts'
import { cities, city, cityPhoto } from '../../domain/world.ts'
import { date, num, t } from '../i18n.ts'
import { build, defaultRequest, editDraft, exploreFrom, set, useAtlas, visit } from '../store.ts'
import { Button, cls, Refine, Stepper, Tabs, Tag, Text, useMoney } from '../ui.tsx'
import { MODE_ICON, MODE_NAME } from './icons.ts'
import { Market } from './Market.tsx'

const byName = <T extends { name: string }>(l: T[]) => l.toSorted((a, b) => a.name.localeCompare(b.name))
/** Edits the draft and keeps the ranking in step with it. */
function useDraft() {
  const { request, exploring } = useAtlas(), c = request ?? defaultRequest()
  const update = (p: Partial<Constraints>) => { const next = { ...c, ...p }; editDraft(p); if (next.intent === 'explore') set({ exploring: { ...exploring, ...exploreFrom(next), region: exploring?.region, sort: exploring?.sort ?? 'match', warm: exploring?.warm } }) }
  return { c, update }
}

export function InterestPicker({ value, onChange }: { value: Interest[]; onChange: (v: Interest[]) => void }) {
  const [all, setAll] = useState(false), shown = INTERESTS.filter((x, i) => all || i < 6 || value.includes(x))
  return <div className="chips" role="group" aria-label={t('Interests')}>{shown.map((i) => <button type="button" key={i} className="chip" aria-pressed={value.includes(i)} onClick={() => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i])}>{t(i)}</button>)}{shown.length < INTERESTS.length && <button type="button" className="chip more" onClick={() => setAll(true)}>{t('More')}</button>}</div>
}

function Basics({ c, update, open: start }: { c: Constraints; update: (p: Partial<Constraints>) => void; open: boolean }) {
  const { units, show, cur } = useMoney(), [open, setOpen] = useState(start), people = c.travelers + c.children
  return <section className={cls('basics', open && 'open')}>
    <button type="button" className="basics-bar" aria-expanded={open} onClick={() => setOpen(!open)}><span><strong>{t('From {x}', { x: city(c.originId).name })}</strong><small>{date(c.start)}, {t('{n} days', { n: c.days })}, {people === 1 ? t('1 traveller') : t('{n} travellers', { n: people })}{c.budget && `, ${t('up to {x}', { x: show(c.budget) })}`}</small></span><SlidersHorizontal size={16} aria-hidden /></button>
    {open && <div className="form">
      <label>{t('From')}<select value={c.originId} onChange={(e) => update({ originId: e.target.value })}>{byName(cities).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>{t('Leaving')}<input type="date" value={c.start} min={new Date().toISOString().slice(0, 10)} onChange={(e) => e.target.value && update({ start: e.target.value })} /></label>
      <label className="wide">{t('Total budget')} ({cur})<input key={cur} inputMode="numeric" autoComplete="off" maxLength={15} placeholder={t('No limit')} value={c.budget ? num(units(c.budget)) : ''} onChange={(e) => { const v = +e.target.value.replace(/\D/g, ''); update({ budget: v > 0 ? major(v, cur) : null }) }} /></label>
      <div className="trio wide"><div className="field"><span>{t('Days')}</span><Stepper label={t('Days')} value={c.days} min={2} max={120} onChange={(days) => update({ days })} /></div>
        <div className="field"><span>{t('Adults')}</span><Stepper label={t('Adults')} value={c.travelers} min={1} max={12} onChange={(travelers) => update({ travelers })} /></div>
        <div className="field"><span>{t('Children')}</span><Stepper label={t('Children')} value={c.children} max={Math.min(8, 12 - c.travelers)} onChange={(children) => update({ children })} /></div></div>
    </div>}
  </section>
}

/** What the reader could not use from the request. Said first, because the traveller believes it was understood. */
const Unread = ({ c }: { c: Constraints }) => (c.unread.length ? <div className="ask"><p>{t('Not used from your text: {x}', { x: c.unread.join(', ') })}. {t('If it is a place, ATLAS may not have it: check the list of cities.')}</p></div> : null)

export function Explore() {
  const { visiting, request } = useAtlas()
  return visiting ? <Market key={visiting} cityId={visiting} /> : request?.intent === 'trip' ? <Draft /> : <Browse />
}

function Browse() {
  const { exploring, rates, hovered } = useAtlas(), { c, update } = useDraft(), { about } = useMoney(), [tab, setTab] = useState<'places' | 'routes'>('places'), [find, setFind] = useState('')
  const q = exploring ?? exploreFrom(c), all = useMemo(() => explore(q, rates), [q, rates])
  const list = find.trim() ? all.filter((x) => plain(`${x.city.name} ${x.city.id} ${t(countryName(x.city.cc))}`).includes(plain(find.trim()))) : all
  const people = c.travelers + c.children
  return <div className="panel-body browse">
    <h2>{t('Explore anywhere')}</h2>
    <Unread c={c} />
    <Basics c={c} update={update} open={false} />
    <Tabs label={t('What to look for')} value={tab} options={[['places', t('Destinations')], ['routes', t('Routes between countries')]]} onChange={setTab} />
    {tab === 'routes' ? <Routes c={c} update={update} /> : <>
      <Refine active={!!c.interests.length || !!q.region || !!q.warm || (q.sort ?? 'match') !== 'match'} beside={<input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('City or country')} aria-label={t('City or country')} />}>
      <InterestPicker value={c.interests} onChange={(interests) => update({ interests })} />
      <div className="filters">
        <label><span className="sr">{t('Region')}</span><select value={q.region ?? ''} onChange={(e) => set({ exploring: { ...q, region: e.target.value || undefined } })}><option value="">{t('Anywhere')}</option>{q.region && !REGIONS[q.region] && <option value={q.region}>{t(q.region)}</option>}{Object.keys(REGIONS).map((r) => <option key={r} value={r}>{t(r)}</option>)}</select></label>
        <label><span className="sr">{t('Sort')}</span><select value={q.sort ?? 'match'} onChange={(e) => set({ exploring: { ...q, sort: e.target.value as 'match' } })}><option value="match">{t('Best match')}</option><option value="price">{t('Lowest cost')}</option><option value="time">{t('Shortest flight')}</option></select></label>
        <button type="button" className="chip" aria-pressed={!!q.warm} title={t('Warm, 24° or more')} onClick={() => set({ exploring: { ...q, warm: !q.warm } })}>{t('Warm')}</button>
      </div></Refine>
      <p className="hint">{t('{n} places', { n: list.length })}. {t('Total for {d} days and {p}, flights included.', { d: c.days, p: people === 1 ? t('1 traveller') : t('{n} travellers', { n: people }) })} <Tag type="estimated" /></p>
      {!list.length && <p className="empty">{t('Nothing matches. Try a longer flight, another region or fewer filters.')}</p>}
      <ul className="cards">{list.map((x) => { const photo = cityPhoto(x.city.id); return (
        <li key={x.city.id} className={cls(hovered === x.city.id && 'on')} onMouseEnter={() => set({ hovered: x.city.id })}>
          <button type="button" onClick={() => visit(x.city.id)} onFocus={() => set({ hovered: x.city.id })}>
            <span className="photo">{photo?.image && <img src={photo.image.url} alt="" loading="lazy" />}{c.cityIds.includes(x.city.id) && <em>{t('In your route')}</em>}</span>
            <strong>{x.city.name}</strong>
            <small>{t(countryName(x.city.cc))}{x.hi !== undefined && `, ${Math.round(x.hi)}°`}</small>
            <span className={cls('price', !x.within && 'bad')}>{about(x.total)}</span>
            <small>{!x.within ? t('Over budget') : <><Plane size={12} aria-hidden /> {Math.round(x.hours)} h, {x.stops ? t('{n} stops', { n: x.stops }) : t('nonstop')}</>}</small>
          </button>
        </li>) })}</ul>
    </>}
    <Cart c={c} update={update} />
  </div>
}

function Routes({ c, update }: { c: Constraints; update: (p: Partial<Constraints>) => void }) {
  const { about, cur } = useMoney(), rates = useAtlas((s) => s.rates), key = `${c.originId}${c.start}${c.travelers}${c.children}`
  const list = useMemo(() => ROUTES.filter((r) => !r.cityIds.includes(c.originId)).flatMap((r) => { const e = estimateRoute(r.cityIds, r.days, c); return e ? [{ r, e }] : [] }), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  /** A ready route never starts over budget: the budget rises to what it costs. */
  const budgetFor = (total: Money, now: Money) => { try { const cost = convert(total, now.currency, rates); return cost.amount * 1.1 > now.amount ? rounded(convert({ ...total, amount: Math.round(total.amount * 1.1) }, cur, rates)) : now } catch { return now } }
  return <>
    <p className="hint">{t('Complete routes with the recommended way to move between cities. Open one and change anything.')} <Tag type="estimated" /></p>
    <ul className="routes">{list.map(({ r, e }) => <li key={r.id}><button type="button" onClick={() => update({ intent: 'trip', budget: c.budget && budgetFor(e.total, c.budget), picks: [], cityIds: r.cityIds, days: r.days, interests: r.interests, assumptions: [], questions: [], unsupported: [], unread: [], excluded: [] })}>
      <span className="strip">{r.cityIds.slice(0, 4).map((id) => <span key={id} className="photo">{cityPhoto(id)?.image && <img src={cityPhoto(id)!.image!.url} alt="" loading="lazy" />}</span>)}</span>
      <span className="row spread"><strong>{t(r.name)}</strong><span className="price">{about(e.total)}</span></span>
      <span className="path">{r.cityIds.map((id, i) => { const L = i ? MODE_ICON[e.modes[i - 1]] : null; return <span key={id}>{L && <L size={13} aria-label={t('then')} />}{city(id).name}</span> })}</span>
      <small>{t('{n} days', { n: r.days })}, {t('{x} between cities', { x: span(e.travelMinutes) })}</small>
    </button></li>)}</ul>
  </>
}

/** What has been picked so far, always in view while browsing. */
export function Cart({ c, update }: { c: Constraints; update: (p: Partial<Constraints>) => void }) {
  if (!c.cityIds.length) return null
  return <div className="sticky cart"><p><strong>{c.cityIds.map((id) => city(id).name).join(' → ')}</strong><small>{t('{n} plans chosen', { n: c.picks?.length ?? 0 })}</small></p><Button kind="primary" onClick={() => { update({ intent: 'trip', days: Math.max(c.days, c.cityIds.length + 2) }); set({ visiting: null }) }}>{t('See my route')} <ArrowRight size={15} aria-hidden /></Button></div>
}

function Draft() {
  const { c, update } = useDraft(), { about } = useMoney(), picks = c.picks ?? [], [more, setMore] = useState(false)
  const free = cities.filter((x) => !c.cityIds.includes(x.id) && x.id !== c.originId), countries = [...Map.groupBy(free, (x) => x.cc)].map(([cc, list]) => ({ cc, name: t(countryName(cc)), list: byName(list) }))
  const addTo = (v: string) => update({ cityIds: [...c.cityIds, ...(v.startsWith('cc:') ? free.filter((x) => x.cc === v.slice(3)).slice(0, 3).map((x) => x.id) : [v])].slice(0, 9) })
  const way = (a: string, b: string) => { const best = adviseLegs(legOptions(a, b, c.start).filter((l) => !c.road || l.mode === 'drive'), c.travelers + c.children)[0]; return best && { Icon: MODE_ICON[best.leg.mode], text: t('Best by {m} to {x}: {time}, {p}', { m: t(MODE_NAME[best.leg.mode]).toLowerCase(), x: city(b).name, time: span(best.leg.minutes), p: about(best.leg.price) }) } }
  const move = (i: number, d: number) => update({ cityIds: c.cityIds.with(i, c.cityIds[i + d]).with(i + d, c.cityIds[i]) })
  return <div className="panel-body draft">
    <Button kind="plain" className="back" onClick={() => update({ intent: 'explore' })}><ArrowLeft size={16} aria-hidden /> {t('Keep exploring')}</Button>
    <h2>{c.assumptions.length ? t('Your request, as understood') : t('Your route')}</h2>
    <Unread c={c} />
    {!!c.questions.length && <div className="ask">{c.questions.map((q) => <p key={q[0]}><Text m={q} /></p>)}</div>}
    <div className="row spread"><h3>{t('Destinations')}</h3>{c.cityIds.length > 2 && !c.road && <Button kind="plain" onClick={() => update({ cityIds: orderRoute(c.cityIds, c.originId) })}>{t('Shortest order')}</Button>}</div>
    <ol className="route-draft">{c.cityIds.map((id, i) => { const n = picks.filter((p) => p.cityId === id).length, hint = i < c.cityIds.length - 1 && way(id, c.cityIds[i + 1]); return <li key={`${id}${i}`}><button type="button" className="name" onClick={() => visit(id)}>{city(id).name}<small>{t(countryName(city(id).cc))}{n > 0 && `, ${t('{n} plans chosen', { n })}`}</small></button><span className="tools"><button type="button" aria-label={t('Move {x} earlier', { x: city(id).name })} disabled={!i} onClick={() => move(i, -1)}><ChevronDown size={16} className="up" /></button><button type="button" aria-label={t('Move {x} later', { x: city(id).name })} disabled={i === c.cityIds.length - 1} onClick={() => move(i, 1)}><ChevronDown size={16} /></button><button type="button" aria-label={t('Remove {x}', { x: city(id).name })} onClick={() => update({ cityIds: c.cityIds.filter((_, k) => k !== i), picks: picks.filter((p) => p.cityId !== id) })}>×</button></span>{hint && <p className="way"><hint.Icon size={14} aria-hidden /> {hint.text}</p>}</li> })}</ol>
    <label className="inline">{t('Add a city')}<select value="" onChange={(e) => e.target.value && addTo(e.target.value)}><option value="">{t('City or whole country')}</option>{countries.sort((a, b) => a.name.localeCompare(b.name)).map(({ cc, name, list }) => <optgroup key={cc} label={name}>{list.length > 1 && <option value={`cc:${cc}`}>{t('All of {x}', { x: name })}</option>}{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select></label>
    <Basics c={c} update={update} open={!!c.assumptions.length} />
    <InterestPicker value={c.interests} onChange={(interests) => update({ interests })} />
    <button type="button" className="fold" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown size={15} aria-hidden /> {t('More options')}</button>
    {more && <div className="col">
      <label className="check"><input type="checkbox" checked={c.road} onChange={(e) => update({ road: e.target.checked })} />{t('Travel between cities by car')}</label>
      <label className="check"><input type="checkbox" checked={c.strict} disabled={!c.budget} onChange={(e) => update({ strict: e.target.checked })} />{t('Never exceed the budget')}</label>
      <label className="check"><input type="checkbox" checked={c.stepFree} onChange={(e) => update({ stepFree: e.target.checked })} />{t('Step-free access needed')}</label></div>}
    {!!(c.assumptions.length + c.unsupported.length) && <details open className="assume"><summary>{t('Assumed for you')}</summary><ul>{[...c.assumptions, ...c.unsupported].map((a) => <li key={a[0]}><Text m={a} /></li>)}</ul></details>}
    <div className="sticky"><Button kind="primary" disabled={!c.cityIds.length} onClick={() => build(c)}>{t('Build this trip')}</Button></div>
  </div>
}
