import { SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { convert, digits, format, rounded } from '../domain/money.ts'
import type { DataType, Money, Msg, Source, Trip } from '../domain/types.ts'
import { date, getLang, moneyLocale, msg, t } from './i18n.ts'
import { useAtlas, useTrip } from './store.ts'

export const cls = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(' ')

export function Mark({ size = 26 }: { size?: number }) {
  return <svg className="mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 7 42M24 4l17 38" /><ellipse cx="24" cy="29" rx="22" ry="7.5" transform="rotate(-18 24 29)" /><circle cx="42.6" cy="20.4" r="3.4" /></svg>
}
export function Button({ kind = 'quiet', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'quiet' | 'plain' | 'icon' }) { return <button type="button" className={cls('btn', kind, className)} {...p} /> }
export const Icon = ({ label, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => <Button kind="icon" aria-label={label} title={label} {...p}>{children}</Button>

const TAG: Record<DataType | 'user', [string, string]> = { live: ['Live', 'Answered by a provider just now'], cached: ['Snapshot', 'Real data stored earlier'], estimated: ['Estimate', 'Calculated by ATLAS, not a quote'], demo: ['Demo', 'Synthetic demonstration offer, not bookable'], user: ['Yours', 'Entered by you'] }
export const Tag = ({ type }: { type: DataType | 'user' }) => <span className={cls('tag', type)} title={t(TAG[type][1])}>{t(TAG[type][0])}</span>
export function SourceNote({ source }: { source: Source }) {
  return <p className="source"><Tag type={source.dataType} /> {source.sourceUrl ? <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">{source.provider}</a> : source.provider}, {new Date(source.retrievedAt).toLocaleString(getLang() === 'es' ? 'es-CO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', hour12: false })}{source.attribution ? `. ${t(source.attribution)}` : ''}</p>
}

/** What to call the flight and hotel prices of a trip, all together. */
export function priceNote(trip: Trip | null): string {
  const kinds = trip ? [trip.flight, ...trip.stops.map((s) => s.stay)].flatMap((x) => (x ? [x.source.dataType === 'demo'] : [])) : []
  return !kinds.length || kinds.every(Boolean) ? t('Demonstration prices') : kinds.some(Boolean) ? t('Some demonstration prices') : t('Real flight and hotel prices')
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
    return { show, about, units, cur, lang, text: (m: Msg) => msg(m, (minor) => show({ amount: minor, currency: own })) }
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
  return <div className="tabs" role="group" aria-label={label}>{options.map(([v, text]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>
}
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close() }, [])
  return <dialog ref={ref} className={cls('dialog', wide && 'wide')} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}><header><h2>{title}</h2><Icon label={t('Close')} onClick={onClose}><X size={18} /></Icon></header><div className="scroll">{children}</div></dialog>
}
export const Dates = ({ a, b }: { a: string; b?: string }) => <time className="mono">{date(a)}{b ? ` → ${date(b)}` : ''}</time>
export const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined)
export function download(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type }))
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
