import type { Money, Rates } from './types.ts'

const digitsCache = new Map<string, number>()
export function digits(currency: string): number {
  if (!digitsCache.has(currency)) digitsCache.set(currency, new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2)
  return digitsCache.get(currency)!
}
export const usd = (whole: number): Money => ({ amount: Math.round(whole * 100), currency: 'USD' })
/** Whole or decimal units typed by a person, to integer minor units. */
export const major = (units: number, currency: string): Money => ({ amount: Math.round(units * 10 ** digits(currency)), currency })

const SCALE = 1_000_000_000n
const scaled = (rate: number) => {
  const [i, f = ''] = rate.toFixed(9).split('.')
  return BigInt(i) * SCALE + BigInt(f.padEnd(9, '0'))
}
const divRound = (a: bigint, b: bigint) => (a >= 0n ? (2n * a + b) / (2n * b) : -((2n * -a + b) / (2n * b)))

/** Integer conversion through the USD base. Throws when a rate is missing: a silent 1:1 would corrupt totals. */
export function convert(m: Money, to: string, rates: Rates): Money {
  if (m.currency === to) return m
  const from = m.currency === 'USD' ? 1 : rates.rates[m.currency], dest = to === 'USD' ? 1 : rates.rates[to]
  if (!from || !dest) throw new Error(`No exchange rate for ${from ? to : m.currency}`)
  const exp = digits(to) - digits(m.currency)
  const num = BigInt(m.amount) * scaled(dest) * (exp > 0 ? 10n ** BigInt(exp) : 1n)
  const den = scaled(from) * (exp < 0 ? 10n ** BigInt(-exp) : 1n)
  return { amount: Number(divRound(num, den)), currency: to }
}

export function sum(list: Money[], currency: string): Money {
  return { currency, amount: list.reduce((s, m) => { if (m.currency !== currency) throw new Error('Mixed currencies'); return s + m.amount }, 0) }
}
export const times = (m: Money, n: number): Money => ({ ...m, amount: Math.round(m.amount * n) })

/** Splits so the shares always add up to the original. */
export function split(m: Money, n: number): Money[] {
  const base = Math.trunc(m.amount / n), rest = m.amount - base * n
  return Array.from({ length: n }, (_, i) => ({ ...m, amount: base + (i < Math.abs(rest) ? Math.sign(rest) : 0) }))
}

export function format(m: Money, locale = 'en', cents = false): string {
  const d = digits(m.currency)
  return new Intl.NumberFormat(locale, { style: 'currency', currency: m.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: cents ? d : 0, maximumFractionDigits: cents ? d : 0 }).format(m.amount / 10 ** d)
}
