import { z } from 'zod'
import type { FlightProvider, FlightSearch } from '../domain/providers.ts'
import { zonedToUtc } from '../domain/time.ts'
import type { FlightOffer } from '../domain/types.ts'
import { digits } from '../domain/money.ts'
import { call, ProviderError } from './net.ts'

const API = 'https://api.duffel.com/air'
const Airport = z.object({ iata_code: z.string().length(3), time_zone: z.string() })
const Carrier = z.object({ name: z.string(), iata_code: z.string().nullish() })
const Offer = z.object({
  id: z.string(), total_amount: z.string().regex(/^\d+(\.\d+)?$/), total_currency: z.string().length(3), expires_at: z.string(), live_mode: z.boolean(),
  slices: z.array(z.object({
    segments: z.array(z.object({
      origin: Airport, destination: Airport, departing_at: z.string(), arriving_at: z.string(), marketing_carrier: Carrier, operating_carrier: Carrier.nullish(), marketing_carrier_flight_number: z.string().nullish(),
      passengers: z.array(z.object({ baggages: z.array(z.object({ type: z.string(), quantity: z.number() })).nullish() })).nullish(),
    })).min(1),
  })).min(1),
  conditions: z.object({ refund_before_departure: z.object({ allowed: z.boolean() }).nullish() }).nullish(),
})

/** Decimal string to integer minor units without floating point. */
export function minor(amount: string, currency: string): number {
  const d = digits(currency), [i, f = ''] = amount.split('.')
  return Number(i) * 10 ** d + Number(f.padEnd(d, '0').slice(0, d) || 0) + (Number(f[d] ?? 0) >= 5 ? 1 : 0)
}
const instant = (t: string, tz: string) => zonedToUtc(t.slice(0, 10), +t.slice(11, 13) * 60 + +t.slice(14, 16), tz)

export function normalize(raw: unknown, cabin: FlightOffer['cabin']): FlightOffer | null {
  const r = Offer.safeParse(raw)
  if (!r.success) return null // an incomplete offer is dropped, never patched with guesses
  const o = r.data
  const slices = o.slices.map((s) => {
    const segments = s.segments.map((g) => ({
      from: g.origin.iata_code, to: g.destination.iata_code, carrier: g.marketing_carrier.name, operating: g.operating_carrier?.name, number: g.marketing_carrier.iata_code && g.marketing_carrier_flight_number ? `${g.marketing_carrier.iata_code}${g.marketing_carrier_flight_number}` : undefined,
      depart: instant(g.departing_at, g.origin.time_zone).toISOString(), arrive: instant(g.arriving_at, g.destination.time_zone).toISOString(),
    }))
    return { segments, minutes: Math.round((Date.parse(segments.at(-1)!.arrive) - Date.parse(segments[0].depart)) / 6e4) }
  })
  if (slices.some((s) => s.minutes <= 0)) return null
  const bags = o.slices.flatMap((s) => s.segments.map((g) => g.passengers?.[0]?.baggages ? g.passengers[0].baggages.filter((b) => b.type === 'checked').reduce((n, b) => n + b.quantity, 0) : null))
  return {
    id: o.id, slices, price: { amount: minor(o.total_amount, o.total_currency), currency: o.total_currency }, cabin, bags: bags.includes(null) ? null : Math.min(...(bags as number[])), refundable: o.conditions?.refund_before_departure?.allowed ?? null, selfTransfer: false,
    // Test tokens return Duffel's sandbox airline, which must never look live
    source: { provider: o.live_mode ? 'Duffel' : 'Duffel sandbox', retrievedAt: new Date().toISOString(), expiresAt: o.expires_at, dataType: o.live_mode ? 'live' : 'demo', sourceUrl: 'https://duffel.com' },
  }
}

export function duffel(token: string, fetcher: typeof fetch = fetch): FlightProvider {
  const headers = { authorization: `Bearer ${token}`, 'duffel-version': 'v2', 'content-type': 'application/json', accept: 'application/json' }
  return {
    name: 'Duffel', capabilities: () => ({ oneWay: true, roundTrip: true, multiCity: true, maxSlices: 6, booking: false }),
    async search(q: FlightSearch, signal) {
      const body = JSON.stringify({ data: { slices: q.slices.map((s) => ({ origin: s.from, destination: s.to, departure_date: s.date })), passengers: [...Array(q.adults).fill({ type: 'adult' }), ...Array(q.children).fill({ type: 'child' })], cabin_class: q.cabin === 'premium' ? 'premium_economy' : q.cabin, max_connections: 2 } })
      const r = await call<{ data?: { offers?: unknown[] } }>(`${API}/offer_requests?return_offers=true&supplier_timeout=15000`, { provider: 'Duffel', op: 'search', timeoutMs: 22_000, init: { method: 'POST', headers, body }, signal, fetcher })
      if (!Array.isArray(r.data?.offers)) throw new ProviderError('Duffel', 'bad-response', 'The provider sent an unexpected answer')
      // Busy routes answer with hundreds of offers: keep the 60 cheapest
      return r.data.offers.flatMap((o) => normalize(o, q.cabin) ?? []).sort((a, b) => a.price.amount - b.price.amount).slice(0, 60)
    },
    async refreshOffer(offer, _q, signal) {
      if (!/^off_\w+$/.test(offer.id)) return null
      const r = await call<{ data?: unknown }>(`${API}/offers/${offer.id}`, { provider: 'Duffel', op: 'refresh', init: { headers }, signal, fetcher })
      return normalize(r.data, offer.cabin)
    },
  }
}
