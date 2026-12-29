import type { Msg } from '../domain/types.ts'
import { countryName } from '../domain/planner.ts'
import es from './es.ts'

export type Lang = 'en' | 'es'
let lang: Lang = 'en'
export const setLang = (l: Lang) => { lang = l; if (typeof document !== 'undefined') document.documentElement.lang = l }
export const getLang = () => lang
const ONE: Record<string, string> = { nights: 'night', activities: 'activity', days: 'day', stops: 'stop', connections: 'connection', conflicts: 'conflict', rooms: 'room', offers: 'offer', cities: 'city', destinations: 'destination', noches: 'noche', actividades: 'actividad', 'días': 'día', escalas: 'escala', conflictos: 'conflicto', habitaciones: 'habitación', ofertas: 'oferta', ciudades: 'ciudad', recargas: 'recarga', tramos: 'tramo', minutos: 'minuto', changes: 'change', places: 'place', plans: 'plan', transbordos: 'transbordo', lugares: 'lugar', planes: 'plan', elegidos: 'elegido', travellers: 'traveller', viajeros: 'viajero' }
const ERRORS = ['{x} is locked in place', '{x} is locked', 'No free slot fits {x} in {y}', 'No free slot fits {x}', 'No plausible connection between {x} and {y}', 'No {x} option between these cities', '{x} not found']
/** Planning rules raise finished English sentences; this finds the template behind one and translates it. */
export function tError(text: string): string {
  if (lang === 'en' || es[text]) return t(text)
  for (const e of ERRORS) { const m = text.match(new RegExp(`^${e.replace(/\{(\w)\}/g, '(?<$1>.+)')}$`)); if (m) return t(e, m.groups) }
  return text
}
/** English text is the key. A missing translation falls back to English, and tests list what is missing. */
export function t(text: string, params?: Record<string, string | number>): string {
  let s = lang === 'es' ? (es[text] ?? text) : text
  if (params?.n === 1) s = s.replace(/(?<=\{n\} )\p{L}+( \p{L}+)?/u, (w) => w.split(' ').map((x) => ONE[x] ?? x).join(' '))
  return params ? s.replace(/\{(\w+)\}/g, (all, k) => (k in params ? String(params[k]) : all)) : s
}
/** A country in the language on screen: the wording of the translations, or the one the browser knows. */
export const country = (cc: string) => { const en = countryName(cc), s = t(en); return s !== en || lang === 'en' ? s : (new Intl.DisplayNames(lang, { type: 'region' }).of(cc) ?? en) }
/** Parameters named money or money2 hold minor units and are formatted by the caller's currency. */
export const msg = (m: Msg, money: (minor: number) => string): string => t(m[0], m[1] && Object.fromEntries(Object.entries(m[1]).map(([k, v]) => [k, k.startsWith('money') ? money(+v) : k === 'name' ? t(String(v)) : typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? date(v) : v])))
const locale = () => (lang === 'es' ? 'es-CO' : 'en-GB')
export const date = (iso: string, style: 'short' | 'long' = 'short') => {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...o }).format(new Date(iso)).replace('.', '')
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}${style === 'long' ? ` ${iso.slice(0, 4)}` : ''}`
}
export const month = (iso: string) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', month: 'long' }).format(new Date(iso))
export const time = (iso: string, tz: string) => new Intl.DateTimeFormat(locale(), { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
export const num = (n: number) => new Intl.NumberFormat(locale()).format(n)
export const moneyLocale = () => (lang === 'es' ? 'es-CO' : 'en')
