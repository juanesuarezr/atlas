import { SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { Budget } from '../domain/budget.ts'
import { convert, digits, format, major, rounded } from '../domain/money.ts'
import { invented } from '../domain/providers.ts'
import type { Money, Msg, Source, Standing, Trip } from '../domain/types.ts'
import { date, getLang, moneyLocale, msg, num, t } from './i18n.ts'
import { useAtlas, useTrip } from './store.ts'

export const cls = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(' ')

export function Mark({ size = 26 }: { size?: number }) {
  return <svg className="mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 7 42M24 4l17 38" /><ellipse cx="24" cy="29" rx="22" ry="7.5" transform="rotate(-18 24 29)" /><circle cx="42.6" cy="20.4" r="3.4" /></svg>
}
export function Button({ kind = 'quiet', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'quiet' | 'plain' | 'icon' }) { return <button type="button" className={cls('btn', kind, className)} {...p} /> }
export const Icon = ({ label, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => <Button kind="icon" aria-label={label} title={label} {...p}>{children}</Button>

const TAG: Record<Standing, [string, string]> = { live: ['Live', 'Answered by a provider in the last day'], cached: ['Historical', 'Real data stored earlier'], expired: ['Expired', 'A real price for other dates, travellers or days ago. Check it again'], unknown: ['Unknown', 'No source knows this cost, so it is not in the total'], estimated: ['Estimate', 'Calculated by ATLAS, not a quote'], demo: ['Demo', 'Test offer from a provider, not bookable'], user: ['Yours', 'Entered by you'] }
export const Tag = ({ type }: { type: Standing }) => <span className={cls('tag', type)} title={t(TAG[type][1])}>{t(TAG[type][0])}</span>
export function SourceNote({ source }: { source: Source }) {
  return <p className="source"><Tag type={source.dataType} /> {source.sourceUrl ? <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">{source.provider}</a> : source.provider}, {new Date(source.retrievedAt).toLocaleString(getLang() === 'es' ? 'es-CO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', hour12: false })}{source.attribution ? `. ${t(source.attribution)}` : ''}</p>
}

/** What to call the flight and hotel prices of a trip, all together. */
export function priceNote(trip: Trip | null): string {
  const kinds = trip ? [trip.flight, ...trip.stops.map((s) => s.stay)].flatMap((x) => (x ? [invented(x) || x.source.dataType === 'demo'] : [])) : []
  return !kinds.length || kinds.every(Boolean) ? t('Estimated prices') : kinds.some(Boolean) ? t('Some estimated prices') : t('Your real prices')
}

/** Money in the currency the traveller chose to see. When no rate exists the original amount is shown instead of a wrong one. */
export function useMoney() {
  const trip = useTrip(), rates = useAtlas((s) => s.rates), lang = useAtlas((s) => s.lang), cur = useAtlas((s) => s.currency), own = trip?.budget.currency ?? cur
  return useMemo(() => {
    const show = (m: Money, cents = false) => { try { return format(convert(m, cur, rates), moneyLocale(), cents) } catch { return format(m, moneyLocale(), cents) } }
    /** Estimates, without digits that would suggest a quote. */
    const about = (m: Money) => { try { return format(rounded(convert(m, cur, rates), 3), moneyLocale()) } catch { return format(rounded(m, 3), moneyLocale()) } }
    /** Whole units for a number field. */
    const units = (m: Money) => { try { return Math.round(convert(m, cur, rates).amount / 10 ** digits(cur)) } catch { return Math.round(m.amount / 10 ** digits(m.currency)) } }
    const here = (m: Money) => { try { return convert(m, cur, rates) } catch { return m } }
    /** Cost and what is left, rounded once here so every screen shows the same figures and they add up. */
    const balance = (b: Budget, limit: Money) => { const cost = rounded(here(b.total), 3), left = here(limit).amount - cost.amount; return { cost, over: left < 0, left: { ...cost, amount: Math.abs(left) } } }
    return { show, about, units, balance, cur, lang, text: (m: Msg) => msg(m, (minor) => show({ amount: minor, currency: own })) }
  }, [cur, own, rates, lang])
}
const COMMON = ['USD', 'EUR', 'GBP', 'COP', 'MXN', 'BRL', 'ARS', 'CLP', 'PEN', 'JPY', 'CAD', 'CHF']
/** Every currency with a published rate. Codes without a name are crypto assets and left out. */
export function CurrencyOptions({ short }: { short?: boolean }) {
  const rates = useAtlas((s) => s.rates), lang = useAtlas((s) => s.lang), own = useAtlas((s) => s.currency)
  const [first, rest] = useMemo(() => { const name = new Intl.DisplayNames(lang, { type: 'currency' }), all = Object.keys({ USD: 1, ...rates.rates }).filter((c) => name.of(c) !== c), of = (l: string[]) => l.map((c): [string, string] => [c, name.of(c)!]); return [of([...new Set([own, ...COMMON])].filter((c) => all.includes(c))), of(all.filter((c) => !COMMON.includes(c) && c !== own).sort())] }, [rates, lang, own])
  const option = ([c, n]: [string, string]) => <option key={c} value={c}>{short ? c : `${c}, ${n}`}</option>
  return <><optgroup label={t('Common')}>{first.map(option)}</optgroup><optgroup label={t('All')}>{rest.map(option)}</optgroup></>
}
export const Text = ({ m }: { m: Msg }) => <>{useMoney().text(m)}</>

export function Stepper({ label, value, min = 0, max = 99, onChange, unit }: { label: string; value: number; min?: number; max?: number; onChange: (n: number) => void; unit?: string }) {
  return <div className="stepper" role="group" aria-label={label}><button type="button" aria-label={t('Less: {x}', { x: label })} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button><output>{value}{unit && <small> {unit}</small>}</output><button type="button" aria-label={t('More: {x}', { x: label })} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></div>
}
/** Filters: always in view on a wide screen, behind one button on a phone so the results come first. */
export function Refine({ active, beside, children }: { active: boolean; beside?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <><div className={cls('refine-bar', !beside && 'alone')}>{beside}<Button className={cls(active && 'some')} aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal size={16} aria-hidden /> {t('Filters')}</Button></div><div className={cls('refine', open && 'open')}>{children}</div></>
}
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => { const on = bar.current?.querySelector<HTMLElement>('[aria-pressed=true]'); if (on) bar.current!.scrollLeft = on.offsetLeft - bar.current!.offsetLeft - 40 }, [value])
  return <div className="tabs" role="group" aria-label={label} ref={bar}>{options.map(([v, text]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>
}
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close() }, [])
  return <dialog ref={ref} className={cls('dialog', wide && 'wide')} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}><header><h2>{title}</h2><Icon label={t('Close')} onClick={onClose}><X size={18} /></Icon></header><div className="scroll">{children}</div></dialog>
}
/** The price the traveller found somewhere else, typed in the currency on screen. `named` also asks what it is. */
export function OwnPrice({ label, named, onSave }: { label: string; named?: string; onSave: (price: Money, name: string) => void }) {
  const cur = useAtlas((s) => s.currency), [name, setName] = useState(''), [amount, setAmount] = useState(''), value = +amount.replace(/\D/g, '')
  return <form className="form own" onSubmit={(e) => { e.preventDefault(); if (value > 0 && (!named || name.trim())) onSave(major(value, cur), name.trim()) }}>
    {named && <label>{named}<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>}
    <label>{label} ({cur})<input inputMode="numeric" autoComplete="off" maxLength={15} value={value ? num(value) : ''} onChange={(e) => setAmount(e.target.value)} /></label>
    <Button type="submit" disabled={!value || (!!named && !name.trim())}>{t('Save to my trip')}</Button>
  </form>
}
export const Dates = ({ a, b }: { a: string; b?: string }) => <time className="mono">{date(a)}{b ? ` → ${date(b)}` : ''}</time>
export const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined)
export function download(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type }))
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
