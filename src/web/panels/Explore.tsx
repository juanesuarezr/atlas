import { useMemo } from 'react'
import { countryName, explore, REGIONS, type Constraints } from '../../domain/planner.ts'
import { major } from '../../domain/money.ts'
import { digits } from '../../domain/money.ts'
import { INTERESTS, type Interest } from '../../domain/types.ts'
import { cities, city } from '../../domain/world.ts'
import { t } from '../i18n.ts'
import { build, exploreFrom, set, useAtlas } from '../store.ts'
import { Button, cls, Stepper, Tabs, Tag, Text } from '../ui.tsx'
import { format } from '../../domain/money.ts'
import { moneyLocale } from '../i18n.ts'

export const defaultRequest = (originId = 'bogota'): Constraints => ({ intent: 'explore', originId, cityIds: [], start: new Date(Date.now() + 75 * 864e5).toISOString().slice(0, 10), days: 10, travelers: 1, children: 0, budget: major(2000, 'USD'), strict: false, interests: [], road: false, stepFree: false, assumptions: [], questions: [], unsupported: [] })

export function InterestPicker({ value, onChange }: { value: Interest[]; onChange: (v: Interest[]) => void }) {
  return <div className="chips" role="group" aria-label={t('Interests')}>{INTERESTS.map((i) => <button type="button" key={i} className="chip" aria-pressed={value.includes(i)} onClick={() => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i])}>{t(i)}</button>)}</div>
}

export function Explore() {
  const { request, exploring, rates, hovered } = useAtlas()
  const c = request ?? defaultRequest()
  const update = (p: Partial<Constraints>) => { const next = { ...c, ...p }; set({ request: next, ...(next.intent === 'explore' ? { exploring: { ...exploring, ...exploreFrom(next), sort: exploring?.sort ?? 'match', warm: exploring?.warm } } : {}) }) }
  const list = useMemo(() => (exploring ? explore(exploring, rates) : []), [exploring, rates])
  const cur = c.budget?.currency ?? 'USD', trip = c.intent === 'trip'
  return (
    <div className="panel-body">
      <h2>{trip ? t('Your request, as understood') : t('Explore anywhere')}</h2>
      {!!c.questions.length && <div className="ask">{c.questions.map((q) => <p key={q[0]}><Text m={q} /></p>)}</div>}
      <div className="form">
        <label>{t('From')}<select value={c.originId} onChange={(e) => update({ originId: e.target.value })}>{cities.toSorted((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>{t('Leaving')}<input type="date" value={c.start} min={new Date().toISOString().slice(0, 10)} onChange={(e) => e.target.value && update({ start: e.target.value })} /></label>
        <label>{t('Total budget')} ({cur})<input type="number" inputMode="numeric" min="0" step="100" placeholder={t('No limit')} value={c.budget ? c.budget.amount / 10 ** digits(cur) : ''} onChange={(e) => update({ budget: +e.target.value > 0 ? major(+e.target.value, cur) : null })} /></label>
        <div className="field"><span>{t('Days')}</span><Stepper label={t('Days')} value={c.days} min={2} max={120} onChange={(days) => update({ days })} /></div>
        <div className="field"><span>{t('Adults')}</span><Stepper label={t('Adults')} value={c.travelers} min={1} max={12} onChange={(travelers) => update({ travelers })} /></div>
        <div className="field"><span>{t('Children')}</span><Stepper label={t('Children')} value={c.children} max={Math.min(8, 12 - c.travelers)} onChange={(children) => update({ children })} /></div>
      </div>
      <InterestPicker value={c.interests} onChange={(interests) => update({ interests })} />

      {trip ? <>
        <h3>{t('Destinations')}</h3>
        <ol className="route-draft">{c.cityIds.map((id, i) => <li key={`${id}${i}`}><span>{city(id).name}</span><small>{t(countryName(city(id).cc))}</small><button type="button" aria-label={t('Remove {x}', { x: city(id).name })} onClick={() => update({ cityIds: c.cityIds.filter((_, k) => k !== i) })}>×</button></li>)}</ol>
        <label className="inline">{t('Add a city')}<select value="" onChange={(e) => e.target.value && update({ cityIds: [...c.cityIds, e.target.value].slice(0, 9) })}><option value="">{t('Choose')}</option>{cities.filter((x) => !c.cityIds.includes(x.id) && x.id !== c.originId).toSorted((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.id}>{x.name}, {t(countryName(x.cc))}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={c.road} onChange={(e) => update({ road: e.target.checked })} />{t('Travel between cities by car')}</label>
        <label className="check"><input type="checkbox" checked={c.strict} disabled={!c.budget} onChange={(e) => update({ strict: e.target.checked })} />{t('Never exceed the budget')}</label>
        <label className="check"><input type="checkbox" checked={c.stepFree} onChange={(e) => update({ stepFree: e.target.checked })} />{t('Step-free access needed')}</label>
        {!!(c.assumptions.length + c.unsupported.length) && <details open className="assume"><summary>{t('Assumed for you')}</summary><ul>{[...c.assumptions, ...c.unsupported].map((a) => <li key={a[0]}><Text m={a} /></li>)}</ul></details>}
        <div className="sticky"><Button kind="primary" disabled={!c.cityIds.length} onClick={() => build(c)}>{t('Build this trip')}</Button><Button onClick={() => update({ intent: 'explore' })}>{t('Explore instead')}</Button></div>
      </> : exploring ? <>
        <div className="row spread">
          <label className="inline">{t('Region')}<select value={exploring.region && REGIONS[exploring.region] ? exploring.region : (exploring.region ?? '')} onChange={(e) => set({ exploring: { ...exploring, region: e.target.value || undefined } })}><option value="">{t('Anywhere')}</option>{exploring.region && !REGIONS[exploring.region] && <option>{exploring.region}</option>}{Object.keys(REGIONS).map((r) => <option key={r} value={r}>{t(r)}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={!!exploring.warm} onChange={(e) => set({ exploring: { ...exploring, warm: e.target.checked } })} />{t('Warm, 24° or more')}</label>
        </div>
        <Tabs label={t('Sort')} value={exploring.sort ?? 'match'} options={[['match', t('Best match')], ['price', t('Lowest cost')], ['time', t('Shortest flight')]]} onChange={(sort) => set({ exploring: { ...exploring, sort } })} />
        <p className="hint"><Tag type="demo" /> {t('Totals combine demonstration fares with estimated daily costs. {n} places compared.', { n: list.length })}</p>
        {!list.length && <p className="empty">{t('Nothing matches. Try a longer flight, another region or fewer filters.')}</p>}
        <ul className="dest">{list.slice(0, 24).map((x) => (
          <li key={x.city.id} className={cls(!x.within && 'over', hovered === x.city.id && 'on')} onMouseEnter={() => set({ hovered: x.city.id })}>
            <button type="button" className="dest-main" onClick={() => set({ hovered: x.city.id })} aria-expanded={hovered === x.city.id}>
              <strong>{x.city.name}</strong><span className="mono big">{format(x.total, moneyLocale())}</span>
              <small>{t(countryName(x.city.cc))}, {Math.round(x.hours)}h {x.stops ? t('{n} stops', { n: x.stops }) : t('nonstop')}{x.hi !== undefined && `, ${Math.round(x.hi)}° / ${Math.round(x.lo!)}°`}</small>{!x.within && <small className="bad">{t('Over budget')}</small>}
            </button>
            {hovered === x.city.id && <div className="dest-more">
              <dl><div><dt>{t('Flights')}</dt><dd>{format(x.flight, moneyLocale())}</dd></div><div><dt>{t('Stay')}</dt><dd>{format(x.stay, moneyLocale())}</dd></div><div><dt>{t('Daily costs')}</dt><dd>{format(x.daily, moneyLocale())}</dd></div></dl>
              {x.reasons.map((r) => <p key={r[0]}><Text m={r} /></p>)}
              <Button kind="primary" onClick={() => update({ intent: 'trip', cityIds: [...new Set([...c.cityIds, x.city.id])] })}>{t('Plan {x}', { x: x.city.name })}</Button>
            </div>}
          </li>))}</ul>
      </> : <Button kind="primary" onClick={() => update({})}>{t('Show me places')}</Button>}
    </div>
  )
}
