import type { Msg } from '../domain/types.ts'
import es from './es.ts'

export type Lang = 'en' | 'es'
let lang: Lang = 'en'
export const setLang = (l: Lang) => { lang = l; document.documentElement.lang = l }
export const getLang = () => lang
/** English text is the key. A missing translation falls back to English, and tests list what is missing. */
export function t(text: string, params?: Record<string, string | number>): string {
  const s = lang === 'es' ? (es[text] ?? text) : text
  return params ? s.replace(/\{(\w+)\}/g, (all, k) => (k in params ? String(params[k]) : all)) : s
}
/** Parameters named money or money2 hold minor units and are formatted by the caller's currency. */
export const msg = (m: Msg, money: (minor: number) => string): string => t(m[0], m[1] && Object.fromEntries(Object.entries(m[1]).map(([k, v]) => [k, k.startsWith('money') ? money(+v) : v])))
const locale = () => (lang === 'es' ? 'es-CO' : 'en-GB')
export const date = (iso: string, style: 'short' | 'long' = 'short') => {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...o }).format(new Date(iso)).replace('.', '')
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}${style === 'long' ? ` ${iso.slice(0, 4)}` : ''}`
}
export const time = (iso: string, tz: string) => new Intl.DateTimeFormat(locale(), { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
export const num = (n: number) => new Intl.NumberFormat(locale()).format(n)
export const moneyLocale = () => (lang === 'es' ? 'es-CO' : 'en')
