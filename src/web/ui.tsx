import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { convert, format } from '../domain/money.ts'
import type { DataType, Money, Msg, Source } from '../domain/types.ts'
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
  return <p className="source"><Tag type={source.dataType} /> {source.sourceUrl ? <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">{source.provider}</a> : source.provider}, {new Date(source.retrievedAt).toLocaleString(getLang() === 'es' ? 'es-CO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{source.attribution ? `. ${t(source.attribution)}` : ''}</p>
}

/** Money in the trip currency. When no rate exists the original amount is shown instead of a wrong one. */
export function useMoney() {
  const trip = useTrip(), rates = useAtlas((s) => s.rates), lang = useAtlas((s) => s.lang), cur = trip?.budget.currency ?? 'USD'
  return useMemo(() => {
    const show = (m: Money, cents = false) => { try { return format(convert(m, cur, rates), moneyLocale(), cents) } catch { return format(m, moneyLocale(), cents) } }
    return { show, cur, lang, text: (m: Msg) => msg(m, (minor) => format({ amount: minor, currency: cur }, moneyLocale())) }
  }, [cur, rates, lang])
}
export const Text = ({ m }: { m: Msg }) => <>{useMoney().text(m)}</>

export function Stepper({ label, value, min = 0, max = 99, onChange, unit }: { label: string; value: number; min?: number; max?: number; onChange: (n: number) => void; unit?: string }) {
  return <div className="stepper" role="group" aria-label={label}><button type="button" aria-label={t('Less: {x}', { x: label })} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button><output>{value}{unit && <small> {unit}</small>}</output><button type="button" aria-label={t('More: {x}', { x: label })} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></div>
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
