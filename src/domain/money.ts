import type { Money, Rates } from './types.ts'

// Fixed on purpose: browsers and Node disagree and change this between versions, which would change the value of saved amounts
const WHOLE = new Set('AFN ALL BIF CLP COP DJF GNF HUF IDR IQD IRR ISK JPY KMF KPW KRW LAK LBP MGA MMK PKR PYG RSD RWF SLL SOS SYP UGX VND VUV XAF XOF XPF YER'.split(' ')), THREE = new Set('BHD JOD KWD LYD OMR TND'.split(' '))
export const digits = (currency: string): number => (WHOLE.has(currency) ? 0 : THREE.has(currency) ? 3 : 2)
// Euro countries first, then one currency per country. Used only to choose what to show before the traveller picks one.
const EURO = 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC MT NL PT SI SK SM VA'.split(' ')
const CURRENCY: Record<string, string> = Object.fromEntries('AE:AED AR:ARS AU:AUD BO:BOB BR:BRL CA:CAD CH:CHF CL:CLP CN:CNY CO:COP CR:CRC CU:CUP CZ:CZK DK:DKK DO:DOP EG:EGP GB:GBP GT:GTQ HK:HKD HN:HNL HU:HUF ID:IDR IL:ILS IN:INR IS:ISK JM:JMD JO:JOD JP:JPY KE:KES KH:KHR KR:KRW LA:LAK LK:LKR MA:MAD MX:MXN MY:MYR NG:NGN NI:NIO NO:NOK NP:NPR NZ:NZD PE:PEN PH:PHP PK:PKR PL:PLN PY:PYG QA:QAR RO:RON SA:SAR SE:SEK SG:SGD TH:THB TN:TND TR:TRY TW:TWD TZ:TZS UY:UYU VN:VND ZA:ZAR'.split(' ').map((x) => x.split(':')))
/** Dollarised countries (US, EC, SV, PA) and unknown ones show US dollars. */
export const currencyOf = (country?: string): string => (country && (EURO.includes(country) ? 'EUR' : CURRENCY[country])) || 'USD'
/** Two significant digits by default, for amounts ATLAS suggests: 6,800,840 pesos reads better as 6,800,000. */
export const rounded = (m: Money, keep = 2): Money => { const step = 10 ** Math.max(digits(m.currency), Math.floor(Math.log10(Math.max(1, m.amount))) - keep + 1); return { ...m, amount: Math.round(m.amount / step) * step } }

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
