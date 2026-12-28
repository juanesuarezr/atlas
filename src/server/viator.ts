// Tours and activities from the Viator Partner API (affiliate, basic access). Ratings, prices and links come from Viator and are shown as given.
import { z } from 'zod'
import { major } from '../domain/money.ts'
import { Money, Source } from '../domain/types.ts'
import { call, ProviderError } from './net.ts'

export const Tour = z.object({
  id: z.string(), title: z.string(), text: z.string(), image: z.string().optional(), rating: z.number().optional(), reviews: z.number().optional(),
  price: Money.optional(), minutes: z.number().optional(), freeCancellation: z.boolean(), url: z.string(), source: Source,
})
export type Tour = z.infer<typeof Tour>

const Product = z.object({
  productCode: z.string(), title: z.string(), description: z.string().default(''), productUrl: z.url({ protocol: /^https$/, hostname: /(^|\.)viator\.com$/ }), flags: z.array(z.string()).default([]),
  images: z.array(z.object({ isCover: z.boolean().optional(), variants: z.array(z.object({ width: z.number(), url: z.url({ protocol: /^https$/ }) })).default([]) })).default([]),
  reviews: z.object({ totalReviews: z.number(), combinedAverageRating: z.number() }).partial().optional(),
  duration: z.object({ fixedDurationInMinutes: z.number(), variableDurationFromMinutes: z.number() }).partial().optional(),
  pricing: z.object({ summary: z.object({ fromPrice: z.number() }).partial().optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional() }).optional(),
})
const list = z.array(z.unknown())
const Answer = z.object({ products: z.union([list, z.object({ results: list.default([]) }).transform((x) => x.results)]) })
/** Viator does not sell in every currency. Others are asked in US dollars and converted on screen. */
const SOLD_IN = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY', 'CHF']

export async function tours(q: { place: string; currency: string; language: 'en' | 'es' }, key: string, fetcher?: typeof fetch): Promise<Tour[]> {
  const body = JSON.stringify({ searchTerm: q.place, searchTypes: [{ searchType: 'PRODUCTS', pagination: { start: 1, count: 24 } }], currency: SOLD_IN.includes(q.currency) ? q.currency : 'USD', productSorting: { sort: 'DEFAULT' } })
  const raw = Answer.safeParse(await call<unknown>('https://api.viator.com/partner/search/freetext', { provider: 'Viator', op: 'tours', ttlMs: 36e5, timeoutMs: 20_000, fetcher, init: { method: 'POST', body, headers: { 'exp-api-key': key, accept: 'application/json;version=2.0', 'accept-language': q.language === 'es' ? 'es-ES' : 'en-US', 'content-type': 'application/json' } } }))
  if (!raw.success) throw new ProviderError('Viator', 'bad-response', 'No tours were returned')
  const source: Source = { provider: 'Viator', retrievedAt: new Date().toISOString(), sourceUrl: 'https://www.viator.com', dataType: 'live' }
  return raw.data.products.flatMap((x) => {
    const r = Product.safeParse(x)
    if (!r.success) return []
    const p = r.data, cover = p.images.find((i) => i.isCover) ?? p.images[0], image = cover?.variants.toSorted((a, b) => Math.abs(a.width - 480) - Math.abs(b.width - 480))[0]?.url
    const from = p.pricing?.summary?.fromPrice, minutes = p.duration?.fixedDurationInMinutes ?? p.duration?.variableDurationFromMinutes
    return [{ id: p.productCode, title: p.title, text: p.description.slice(0, 240), image, rating: p.reviews?.combinedAverageRating, reviews: p.reviews?.totalReviews, price: from !== undefined && p.pricing?.currency ? major(from, p.pricing.currency) : undefined, minutes, freeCancellation: p.flags.includes('FREE_CANCELLATION'), url: p.productUrl, source }]
  })
}
