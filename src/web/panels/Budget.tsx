import { Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { budget } from '../../domain/budget.ts'
import { major, split } from '../../domain/money.ts'
import { invented } from '../../domain/providers.ts'
import { pickStay, uid } from '../../domain/trip.ts'
import { EXPENSE_CATEGORIES, type Expense, type Trip } from '../../domain/types.ts'
import { city } from '../../domain/world.ts'
import { num, t } from '../i18n.ts'
import { patch, run, say, useAtlas } from '../store.ts'
import { Button, cls, CurrencyOptions, Icon, Stepper, Tag, Text, useMoney } from '../ui.tsx'

export function BudgetView({ trip }: { trip: Trip }) {
  const rates = useAtlas((s) => s.rates), { show, about, units, balance, cur } = useMoney()
  const b = useMemo(() => budget(trip, rates), [trip, rates]), { cost, left, over } = balance(b, trip.budget), people = trip.travelers.length
  const [form, setForm] = useState({ label: '', amount: '', currency: cur, category: 'other' as Expense['category'], scope: 'shared' as Expense['scope'], every: 'once' as Expense['every'] })
  const top = b.byCategory[0]?.[1].amount ?? 1, used = Math.min(100, (b.total.amount / Math.max(1, trip.budget.amount)) * 100)
  const addExpense = () => { if (!form.label.trim() || !(+form.amount > 0)) return say('Give the expense a name and an amount.', { bad: true }); patch({ expenses: [...trip.expenses, { id: uid('x'), label: form.label.trim(), category: form.category, amount: major(+form.amount, form.currency), scope: form.scope, every: form.every, paid: false }] }); setForm({ ...form, label: '', amount: '' }) }
  const tier = (n: 1 | 2 | 3) => patch({ stops: trip.stops.map((s) => (s.locked || (s.stay && !invented(s.stay)) ? s : { ...s, stay: pickStay(trip, s.cityId, n) })) })
  const level = trip.stops.length ? Math.round(trip.stops.reduce((s, x) => s + (x.stay?.comfort ?? 3), 0) / trip.stops.length) : 3
  return <div className="panel-body">
    <h2>{t('Budget')}</h2>
    <dl className="total">
      <div><dt><label htmlFor="limit">{t('Your budget')}</label></dt><dd><input id="limit" className="mono" inputMode="numeric" autoComplete="off" key={`${trip.budget.amount}${cur}`} defaultValue={num(units(trip.budget))} onFocus={(e) => e.target.select()} onBlur={(e) => { const v = +e.target.value.replace(/[.,]\d{1,2}$/, '').replace(/\D/g, ''); if (v > 0 && v !== units(trip.budget)) patch({ budget: major(v, cur) }); else e.target.value = num(units(trip.budget)) }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></dd></div>
      <div><dt>{t('The trip costs about')}</dt><dd><strong className="mono">{show(cost)}</strong></dd></div>
      <div className={over ? 'bad' : 'good'}><dt>{over ? t('Over budget by') : t('You have left')}</dt><dd className="mono">{show(left)}</dd></div>
    </dl>
    <div className={cls('gauge', over && 'over')} role="img" aria-label={t('{n}% of the budget', { n: Math.round((b.total.amount / Math.max(1, trip.budget.amount)) * 100) })}><i style={{ width: `${used}%` }} /></div>
    <p className="hint">{[people > 1 && t('{x} per person', { x: about(split(b.total, people)[0]) }), t('{x} a day', { x: about(b.perDay) }), b.paid.amount > 0 && t('{x} already paid', { x: about(b.paid) })].filter(Boolean).join(', ')}</p>
    <p className="hint">{b.real.amount ? t('{n}% of this cost has a price from you or a provider. The rest is an estimate.', { n: Math.round((b.real.amount / Math.max(1, b.subtotal.amount)) * 100) }) : t('All of it is an estimate until you save a real price in Flights or Stays.')}</p>

    <h3>{t('By category')}</h3>
    <ul className="bars">{b.byCategory.map(([k, m]) => <li key={k}><span>{t(k)}</span><i style={{ width: `${(m.amount / top) * 100}%` }} /><b className="mono">{about(m)}</b></li>)}<li><span>{t('contingency')}</span><i style={{ width: `${(b.contingency.amount / top) * 100}%` }} /><b className="mono">{about(b.contingency)}</b></li></ul>
    <details className="more"><summary>{t('By destination')}</summary>
    <ul className="bars">{b.byStop.map(([id, m]) => { const s = trip.stops.find((x) => x.id === id); return <li key={id}><span>{s ? city(s.cityId).name : id}</span><i style={{ width: `${(m.amount / (b.byStop[0]?.[1].amount || 1)) * 100}%` }} /><b className="mono">{about(m)}</b></li> })}</ul>
    </details>
    {!!b.unknowns.length && <><h3>{t('Not in the total')}</h3><ul className="unknown">{b.unknowns.map((u, i) => <li key={i}><Text m={u} /></li>)}</ul></>}

    <details className="more"><summary>{t('What if')}</summary>
    <div className="form">
      <div className="field"><span>{t('Travellers')}</span><Stepper label={t('Travellers')} value={trip.travelers.length} min={1} max={12} onChange={(travelers) => run('updateTripConstraints', { travelers })} /></div>
      <div className="field"><span>{t('Days')}</span><Stepper label={t('Days')} value={trip.days} min={Math.max(2, trip.stops.length + 1)} max={120} onChange={(days) => run('updateTripConstraints', { days })} /></div>
      <label>{t('Leaving')}<input type="date" value={trip.start} onChange={(e) => e.target.value && run('updateTripConstraints', { start: e.target.value })} /></label>
      <label>{t('Stay level')}<select value={level <= 2 ? 1 : level === 3 ? 2 : 3} onChange={(e) => tier(+e.target.value as 1)}><option value={1}>{t('Simple')}</option><option value={2}>{t('Comfortable')}</option><option value={3}>{t('Upscale')}</option></select></label>
    </div>
    <label className="slider">{t('Food allowance')}: <output>{trip.foodLevel}%</output><input type="range" min={50} max={250} step={10} value={trip.foodLevel} onChange={(e) => patch({ foodLevel: +e.target.value })} /></label>
    <label className="slider">{t('Contingency')}: <output>{trip.contingencyPct}%</output><input type="range" min={0} max={25} value={trip.contingencyPct} onChange={(e) => patch({ contingencyPct: +e.target.value })} /></label>
    <label className="check"><input type="checkbox" checked={trip.budgetStrict} onChange={(e) => patch({ budgetStrict: e.target.checked })} />{t('Never exceed the budget')}</label>
    <p className="hint">{t('Changing dates, days or travellers estimates the flight again. A price you saved yourself stays until you remove it.')}</p>
    </details>
    <details className="more"><summary>{t('Every line')}</summary>
    <ul className="lines">{b.lines.filter((l) => !l.unknown || l.money.amount).map((l) => <li key={l.id}><label className="check"><input type="checkbox" checked={l.paid} disabled={l.id.startsWith('x-')} onChange={() => patch({ paid: l.paid ? trip.paid.filter((x) => x !== l.id) : [...trip.paid, l.id] })} /><span className="sr">{t('Paid')}: </span><span><Text m={l.label} /><small>{t(l.category)}</small></span></label><Tag type={l.dataType} /><b className="mono">{show(l.money, true)}</b>{l.id.startsWith('x-') && <Icon label={t('Remove {x}', { x: l.label[0] })} onClick={() => patch({ expenses: trip.expenses.filter((e) => `x-${e.id}` !== l.id) })}><Trash2 size={14} /></Icon>}</li>)}</ul>
    </details>
    <details className="more"><summary>{t('Add an expense')}</summary>
    <form className="form" onSubmit={(e) => { e.preventDefault(); addExpense() }}>
      <label>{t('Name')}<input value={form.label} maxLength={120} onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>
      <label>{t('Amount')}<input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
      <label>{t('Currency')}<select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}><CurrencyOptions short /></select></label>
      <label>{t('Category')}<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Expense['category'] })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></label>
      <label>{t('Who pays')}<select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as 'shared' })}><option value="shared">{t('Shared by all')}</option><option value="person">{t('Each person')}</option></select></label>
      <label>{t('How often')}<select value={form.every} onChange={(e) => setForm({ ...form, every: e.target.value as 'once' })}><option value="once">{t('Once')}</option><option value="day">{t('Every day')}</option><option value="night">{t('Every night')}</option></select></label>
      <Button kind="primary" type="submit">{t('Add')}</Button>
    </form>
    </details>
    <p className="source"><Tag type={rates.source.dataType} /> {t('Exchange rates of {d} from {x}.', { d: rates.date, x: rates.source.provider })} {t(rates.source.attribution ?? '')} {b.exposure.length > 1 && t('Currencies in this budget: {x}', { x: b.exposure.map(([k]) => k).join(', ') })}</p>
  </div>
}
