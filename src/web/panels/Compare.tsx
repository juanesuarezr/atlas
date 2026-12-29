import { useMemo, useState } from 'react'
import { diffTrips, whatIfs } from '../../domain/commands.ts'
import { metrics, optimizeTrip, type OptimizeReport, type Weights } from '../../domain/optimize.ts'
import { invented } from '../../domain/providers.ts'
import { span } from '../../domain/time.ts'
import { conflicts, fitNights } from '../../domain/trip.ts'
import { budget } from '../../domain/budget.ts'
import type { Msg, Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import type { CommandName } from '../../domain/commands.ts'
import { num, t } from '../i18n.ts'
import { add, commit, consider, duplicate, open, remove, run, saveVersion, say, set, useAtlas } from '../store.ts'
import { SCENARIO } from '../world/View.tsx'
import { Button, cls, Tag, Text, useMoney } from '../ui.tsx'
import { TripTabs } from './Plan.tsx'

const NAME = { balanced: 'Best balance', cheapest: 'Cheapest', fastest: 'Least travel time', comfort: 'Least tiring', immersive: 'Most time there', custom: 'Your priorities' }
export function Compare({ trip }: { trip: Trip }) {
  const { trips, rates, versions } = useAtlas(), { show } = useMoney()
  const [report, setReport] = useState<OptimizeReport | null>(null), [w, setW] = useState<Weights>({ cost: 2, time: 1, comfort: 1 })
  const group = Object.values(trips).filter((x) => x.groupId === trip.groupId).slice(0, 5), others = Object.values(trips).filter((x) => x.groupId !== trip.groupId)
  const cols = useMemo(() => group.map((x) => ({ x, m: metrics(x, rates), b: budget(x, rates) })), [trips, rates, trip.groupId]) // eslint-disable-line react-hooks/exhaustive-deps
  const minor = (amount: number) => show({ amount, currency: trip.budget.currency })
  const go = (custom?: Weights) => setReport(optimizeTrip(trip, rates, custom))
  const cat = (b: (typeof cols)[number]['b'], names: string[]) => b.byCategory.filter(([k]) => names.includes(k)).reduce((s, [, m]) => s + m.amount, 0)
  const rows: [string, (c: (typeof cols)[number]) => string, ((c: (typeof cols)[number]) => number)?][] = [
    [t('Estimated total'), (c) => minor(c.m.total), (c) => c.m.total], [t('Confirmed'), (c) => minor(c.b.confirmed.amount)], [t('Flights'), (c) => minor(cat(c.b, ['flights'])), (c) => cat(c.b, ['flights'])], [t('Stays'), (c) => minor(cat(c.b, ['accommodation', 'fees'])), (c) => cat(c.b, ['accommodation', 'fees'])],
    [t('Transport'), (c) => minor(cat(c.b, ['ground transport', 'airport transfers', 'fuel', 'charging', 'rental car', 'parking']))], [t('Activities'), (c) => minor(cat(c.b, ['activities']))], [t('Food'), (c) => minor(cat(c.b, ['food']))],
    [t('Time in transit'), (c) => span(c.m.minutes), (c) => c.m.minutes], [t('Connections'), (c) => num(c.m.connections), (c) => c.m.connections], [t('Changes of stay'), (c) => num(c.m.stayChanges), (c) => c.m.stayChanges], [t('Destinations'), (c) => num(c.m.stops)], [t('Free daytime hours'), (c) => num(c.m.freeHours), (c) => -c.m.freeHours], [t('Flights crossing midnight'), (c) => num(c.m.overnight)],
    [t('Refundable flight'), (c) => (c.x.flight ? (c.x.flight.refundable === null ? t('Unknown') : c.x.flight.refundable ? t('Yes') : t('No')) : t('None'))], [t('Conflicts'), (c) => num(c.m.conflicts), (c) => c.m.conflicts], [t('With a real price'), (c) => minor(c.m.real)], [t('Unknown costs'), (c) => num(c.b.unknowns.length), (c) => c.b.unknowns.length],
  ]
  const borrow = (from: Trip, what: 'flight' | 'stays') => {
    const copy = duplicate(trip, `${trip.name.replace(/ · [^·]*$/, '')} · ${t('mix')}`)
    try { commit(what === 'flight' ? fitNights({ ...copy, flight: from.flight }) : { ...copy, stops: copy.stops.map((s) => ({ ...s, stay: from.stops.find((y) => y.cityId === s.cityId)?.stay ?? s.stay })) }); open(copy.id); set({ mode: 'compare' }) } catch (e) { say((e as Error).message, { bad: true }) }
  }
  return <div className="panel-body">
    <TripTabs trip={trip} />
    <h2>{t('Compare')}</h2>
    {(!trip.flight || invented(trip.flight) || trip.stops.some((s) => invented(s.stay))) && <p className="hint"><Tag type="estimated" /> {t('Good for comparing routes and pace. To decide what to buy, look at real prices in Flights and Stays.')}</p>}
    <div className="row"><Button kind="primary" onClick={() => go()}>{t('Find better versions')}</Button><Button disabled={group.length > 4} onClick={() => { duplicate(trip, `${trip.name.replace(/ · [^·]*$/, '')} · ${t('copy')} ${group.length}`) }}>{t('Duplicate this one')}</Button></div>
    <details className="assume"><summary>{t('Set your own priorities')}</summary>{([['cost', 'Lower cost'], ['time', 'Less travel time'], ['comfort', 'More comfort']] as const).map(([k, label]) => <label className="slider" key={k}>{t(label)}: <output>{w[k]}</output><input type="range" min={0} max={5} value={w[k]} onChange={(e) => setW({ ...w, [k]: +e.target.value })} /></label>)}<Button disabled={!w.cost && !w.time && !w.comfort} onClick={() => go(w)}>{t('Optimize with these')}</Button></details>

    {report && <section className="report" aria-live="polite">
      {report.reason && <p className="bad"><Text m={report.reason} /></p>}
      {!!report.relax.length && <><p>{t('Any of these would make it possible:')}</p><ul className="relax">{report.relax.map((r, i) => <li key={i}><span><Text m={r.msg} /></span><Button onClick={() => { run(r.command as CommandName, r.args); setReport(null) }}>{t('Do it')}</Button></li>)}</ul></>}
      {report.frontier.length > 1 && <Frontier report={report} money={minor} />}
      <ul className="offers">{report.alternatives.map((a) => <li key={a.strategy}><div className="row spread"><strong>{t(NAME[a.strategy])}</strong><span className="mono big">{minor(a.metrics.total)}</span></div><small>{a.trip.stops.map((s) => city(s.cityId).name).join(' → ')}. {t('{x} in transit, {n} connections', { x: span(a.metrics.minutes), n: a.metrics.connections })}{a.metrics.conflicts > 0 && `. ${t('{n} conflicts to resolve', { n: a.metrics.conflicts })}`}</small>{trip.budget.amount > 0 && a.metrics.total > trip.budget.amount && <p className="bad">{t('Over your budget by {x}', { x: minor(a.metrics.total - trip.budget.amount) })}</p>}<ul className="why">{a.why.map((m, i) => <li key={i}><Text m={m} /></li>)}<li>{t('Keeps your {n} activities', { n: a.trip.items.length })}{a.metrics.unknowns > 0 && `. ${a.metrics.unknowns === 1 ? t('1 cost is unknown') : t('{n} costs are unknown', { n: a.metrics.unknowns })}`}</li></ul><Button onClick={() => { useAtlas.setState((s) => ({ trips: { ...s.trips, [a.trip.id]: { ...a.trip, name: `${trip.name.replace(/ · [^·]*$/, '')} · ${t(NAME[a.strategy])}` } } })); setReport({ ...report, alternatives: report.alternatives.filter((x) => x !== a) }) }}>{t('Keep as a scenario')}</Button></li>)}</ul>
      <details className="assume"><summary>{t('How this was calculated')}</summary><p>{t('{n} combinations evaluated in {ms} ms, {f} on the efficient frontier. Status: {s}.', { n: num(report.explored), ms: report.ms, f: report.frontier.length, s: t(report.status) })}</p><ul>{report.assumptions.map((m, i) => <li key={i}><Text m={m} /></li>)}</ul></details>
    </section>}

    <h3>{t('What if')}</h3>
    <div className="chips" role="group" aria-label={t('What if')}>{whatIfs(trip).map((w) => <button type="button" className="chip" key={w.label.map((x) => JSON.stringify(x)).join()} onClick={() => consider(w.command, w.args)}><Text m={w.label} /></button>)}</div>

    <h3>{t('Your scenarios')}</h3>
    <div className="scroll-x" tabIndex={0} role="region" aria-label={t('Your scenarios')}><table><thead><tr><th scope="col"><span className="sr">{t('Measure')}</span></th>{cols.map(({ x }, i) => <th scope="col" key={x.id} className={cls(x.id === trip.id && 'on')}><i style={{ background: SCENARIO[i].hex }} />{x.name.split(' · ')[1] ?? t('Original')}<small>{x.stops.map((s) => city(s.cityId).name).join(', ')}</small></th>)}</tr></thead>
      <tbody>{rows.map(([label, f, best]) => { const lo = best && cols.length > 1 ? Math.min(...cols.map(best)) : NaN, tie = best && cols.every((c) => best(c) === lo); return <tr key={label}><th scope="row">{label}</th>{cols.map((c) => <td key={c.x.id} className={cls('mono', best && !tie && best(c) === lo && 'best')}>{f(c)}</td>)}</tr> })}
        <tr><th scope="row">{t('Risks')}</th>{cols.map(({ x }) => <td key={x.id} className="risk">{conflicts(x).filter((c) => c.severity !== 'info' || c.id === 'self').slice(0, 2).map((c) => <p key={c.id}><Text m={c.msg} /></p>)}</td>)}</tr>
        <tr><th scope="row"><span className="sr">{t('Actions')}</span></th>{cols.map(({ x }) => <td key={x.id}><div className="col">{x.id === trip.id ? <span className="hint">{t('Editing this one')}</span> : <><Button kind="primary" onClick={() => { open(x.id); set({ mode: 'plan' }) }}>{t('Use this one')}</Button>{x.flight && <Button onClick={() => borrow(x, 'flight')}>{t('Mix in its flight')}</Button>}<Button onClick={() => borrow(x, 'stays')}>{t('Mix in its stays')}</Button><Button onClick={() => remove(x.id)}>{t('Delete')}</Button></>}</div></td>)}</tr></tbody></table></div>
    {group.length < 2 && <p className="empty">{t('One scenario so far. Find better versions or duplicate this one, then edit the copy.')}</p>}

    <h3>{t('Earlier versions')}</h3>
    <Button onClick={() => { saveVersion(t('Saved by hand')); say('Version saved.') }}>{t('Save a version now')}</Button>
    <ul className="versions">{(versions[trip.id] ?? []).map((v) => { const d: Msg[] = diffTrips(v.trip, trip, rates); return <li key={v.at + v.label}><details><summary>{new Date(v.at).toLocaleString()}, {t(v.label)}</summary>{d.length ? <ul>{d.slice(0, 12).map((m, i) => <li key={i}><Text m={m} /></li>)}</ul> : <p>{t('Same as now')}</p>}</details><Button onClick={() => { saveVersion(t('Before restoring')); commit({ ...v.trip, id: trip.id }) }}>{t('Restore')}</Button></li> })}</ul>
    {!!others.length && <><h3>{t('Other trips')}</h3><ul className="versions">{others.map((o) => <li key={o.id}><span>{o.name}</span><Button onClick={() => add({ ...o, id: crypto.randomUUID(), groupId: trip.groupId, name: `${trip.name.split(' · ')[0]} · ${o.name.replace(' · ', ', ')}` })}>{t('Compare here')}</Button></li>)}</ul></>}
  </div>
}

function Frontier({ report, money }: { report: OptimizeReport; money: (n: number) => string }) {
  const f = report.frontier, c = f.map((p) => p.cost), m = f.map((p) => p.minutes), x0 = Math.min(...m), x1 = Math.max(...m), y0 = Math.min(...c), y1 = Math.max(...c)
  const x = (v: number) => 14 + ((v - x0) / Math.max(1, x1 - x0)) * 272, y = (v: number) => 108 - ((v - y0) / Math.max(1, y1 - y0)) * 92
  return <figure className="frontier"><svg viewBox="0 0 300 122" role="img" aria-label={t('Each dot is a plan that nothing beats on cost, time and comfort at once')}><path d="M14 8V112H292" />{f.slice(0, 400).map((p, i) => <circle key={i} cx={x(p.minutes)} cy={y(p.cost)} r={3.4}><title>{`${money(p.cost)}, ${span(p.minutes)}`}</title></circle>)}</svg><figcaption>{t('Up: costlier. Right: more hours in transit ({a} to {b}). Each dot is a plan that nothing beats on cost, time and comfort at once.', { a: span(x0), b: span(x1) })}</figcaption></figure>
}
