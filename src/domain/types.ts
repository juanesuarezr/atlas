import { z } from 'zod'

// The security policy of the page forbids building code from text, so zod must not even try
z.config({ jitless: true })
import { findCity } from './world.ts'

export const SCHEMA_VERSION = 1

const id = z.string().min(1).max(160)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), 'Not a real date')
const httpUrl = z.url({ protocol: /^https?$/ })
const lat = z.number().min(-90).max(90)
const lon = z.number().min(-180).max(180)

export const Money = z.object({ amount: z.number().int().safe(), currency: z.string().regex(/^[A-Z]{3}$/) })
export type Money = z.infer<typeof Money>

export const DataType = z.enum(['live', 'cached', 'estimated', 'demo', 'user'])
export type DataType = z.infer<typeof DataType>
/** What a price is worth today. 'expired' and 'unknown' are never stored: they follow from the trip and the clock. */
export type Standing = DataType | 'expired' | 'unknown'

export const Source = z.object({
  provider: z.string().max(80), retrievedAt: z.string().max(40), expiresAt: z.string().max(40).optional(),
  sourceUrl: httpUrl.optional(), dataType: DataType, attribution: z.string().max(300).optional(),
})
export type Source = z.infer<typeof Source>

export const Cabin = z.enum(['economy', 'premium', 'business', 'first'])
export type Cabin = z.infer<typeof Cabin>

/** What a price was asked for. When the trip stops matching it, the price no longer holds. */
export const Terms = z.object({ from: isoDate, nights: z.number().int().min(0).max(200), party: z.number().int().min(1).max(12) })
export type Terms = z.infer<typeof Terms>

const offset = z.string().regex(/^[+-]\d{2}:\d{2}$/).optional()
/** fromTz and toTz are set only for airports whose zone ATLAS does not bundle. */
export const Segment = z.object({
  from: z.string().length(3), to: z.string().length(3), carrier: z.string().max(80), operating: z.string().max(80).optional(), number: z.string().max(12).optional(),
  depart: z.string().max(40), arrive: z.string().max(40), fromTz: offset, toTz: offset,
})
export type Segment = z.infer<typeof Segment>
export const FlightSlice = z.object({ segments: z.array(Segment).min(1).max(6), minutes: z.number().int().positive(), bookingUrl: httpUrl.optional() })
export type FlightSlice = z.infer<typeof FlightSlice>
export const FlightOffer = z.object({
  id, slices: z.array(FlightSlice).min(1).max(8), price: Money, cabin: Cabin,
  bags: z.number().int().min(0).nullable(), refundable: z.boolean().nullable(), selfTransfer: z.boolean(), bookingUrl: httpUrl.optional(), source: Source, quoted: Terms.optional(),
})
export type FlightOffer = z.infer<typeof FlightOffer>

export const StayKind = z.enum(['hostel', 'guesthouse', 'apartment', 'hotel', 'boutique', 'resort'])
export const StayOffer = z.object({
  id, cityId: id, name: z.string().max(120), kind: StayKind, lat, lon, near: z.string().max(120).optional(),
  nightly: Money, capacity: z.number().int().positive(), comfort: z.number().int().min(1).max(5), rating: z.number().min(0).max(10).optional(), reviews: z.number().int().optional(),
  mandatoryFees: Money.nullable(), // per room per night. null = unknown, zero = known to be zero
  privateRoom: z.boolean(), privateBath: z.boolean(), breakfast: z.boolean(), kitchen: z.boolean(), wifi: z.boolean(), stepFree: z.boolean(), freeCancellation: z.boolean(),
  bookingUrl: httpUrl.optional(), source: Source, quoted: Terms.optional(),
})
export type StayOffer = z.infer<typeof StayOffer>

export const Mode = z.enum(['train', 'bus', 'drive', 'flight', 'ferry'])
export type Mode = z.infer<typeof Mode>
export const Leg = z.object({
  mode: Mode, minutes: z.number().int().positive(), km: z.number().nonnegative(), price: Money, perPerson: z.boolean(), transfers: z.number().int().min(0),
  departMin: z.number().int().min(0).max(1439), locked: z.boolean(), source: Source, note: z.string().max(300).optional(),
})
export type Leg = z.infer<typeof Leg>

export const Stop = z.object({ id, cityId: id, nights: z.number().int().min(1).max(120), stay: StayOffer.nullable(), locked: z.boolean() })
export type Stop = z.infer<typeof Stop>

export const Item = z.object({
  id, stopId: id, day: z.number().int().min(0).max(120), start: z.number().int().min(0).max(1439), minutes: z.number().int().min(5).max(1440),
  title: z.string().min(1).max(160), url: httpUrl.max(600).optional(), category: z.string().max(40), placeId: id.optional(), lat: lat.optional(), lon: lon.optional(),
  cost: Money.nullable(), costBasis: z.enum(['user', 'allowance', 'free', 'food', 'quote', 'unknown']),
  status: z.enum(['planned', 'confirmed']), locked: z.boolean(), optional: z.boolean(), priority: z.number().int().min(1).max(3), notes: z.string().max(2000),
})
export type Item = z.infer<typeof Item>

export const EXPENSE_CATEGORIES = ['insurance', 'visa', 'baggage', 'rental car', 'fuel', 'tolls', 'parking', 'connectivity', 'shopping', 'events', 'taxes', 'fees', 'other'] as const
export const Expense = z.object({
  id, label: z.string().min(1).max(120), category: z.enum(EXPENSE_CATEGORIES), amount: Money,
  scope: z.enum(['shared', 'person']), every: z.enum(['once', 'day', 'night']), paid: z.boolean(),
})
export type Expense = z.infer<typeof Expense>

export const Road = z.object({
  vehicle: z.enum(['rental', 'own']), fuel: z.enum(['petrol', 'diesel', 'electric']), per100km: z.number().positive().max(100), fuelPrice: Money,
  rangeKm: z.number().positive().max(1500), maxDailyMinutes: z.number().int().min(30).max(900), avoidTolls: z.boolean(), avoidFerries: z.boolean(), rentalPerDay: Money, parkingPerNight: Money,
})
export type Road = z.infer<typeof Road>

export const INTERESTS = ['beach', 'mountain', 'urban', 'nature', 'food', 'nightlife', 'culture', 'history', 'shopping', 'adventure', 'family', 'romantic', 'remote'] as const
export type Interest = (typeof INTERESTS)[number]

export const Traveler = z.object({ id, name: z.string().min(1).max(60), type: z.enum(['adult', 'child']) })
export type Traveler = z.infer<typeof Traveler>

export const Trip = z.object({
  schema: z.literal(SCHEMA_VERSION), id, groupId: id, name: z.string().min(1).max(120), updatedAt: z.string().max(40),
  originId: id, start: isoDate, days: z.number().int().min(1).max(180), returnHome: z.boolean(),
  travelers: z.array(Traveler).min(1).max(12), budget: Money, budgetStrict: z.boolean(), contingencyPct: z.number().int().min(0).max(50),
  interests: z.array(z.enum(INTERESTS)), stepFree: z.boolean(), cabin: Cabin, airports: z.record(z.string(), z.string().regex(/^[A-Z]{3}$/)).optional(), foodLevel: z.number().int().min(50).max(300),
  stops: z.array(Stop).max(12), legs: z.array(Leg).max(12), flight: FlightOffer.nullable(), flightLocked: z.boolean(),
  items: z.array(Item).max(600), expenses: z.array(Expense).max(200), paid: z.array(z.string().max(120)).max(400), rejected: z.array(z.string().max(160)).max(200),
  road: Road.nullable(), prefer: z.enum(['train', 'bus', 'ferry']).optional(), rationale: z.string().max(600).optional(),
}).superRefine((t, ctx) => {
  const ids = new Set(t.stops.map((s) => s.id))
  if (ids.size !== t.stops.length) ctx.addIssue({ code: 'custom', message: 'Duplicate stop ids' })
  if (t.legs.length !== Math.max(0, t.stops.length - 1)) ctx.addIssue({ code: 'custom', message: 'Legs do not match stops' })
  for (const c of [t.originId, ...t.stops.map((s) => s.cityId)]) if (!findCity(c)) ctx.addIssue({ code: 'custom', message: `Unknown city ${c}` })
  for (const i of t.items) if (!ids.has(i.stopId)) ctx.addIssue({ code: 'custom', message: `Item ${i.id} points to a missing stop` })
})
export type Trip = z.infer<typeof Trip>

/** A user-facing message: an English template (also the i18n key) and its parameters. */
export type Msg = [template: string, params?: Record<string, string | number>]

export type City = {
  id: string; name: string; cc: string; lat: number; lon: number; tz: string; airports: string[]; land: string; tags: string[]
  nights: number; nightly: number; food: number; transit: number; climate: { hi: number; lo: number; wetDays: number }[]
  /** Set only for a city outside the bundled ones: where its prices are borrowed from. */
  like?: string
}
export type Airport = { name: string; city: string; cc: string; lat: number; lon: number; tz: string }
export type Place = {
  id: string; cityId: string; name: string; description: string; category: string; visitMinutes: number; lat: number; lon: number; rank: number
  hours?: string; website?: string; wheelchair?: string; fee?: string; image?: { url: string; page: string; license: string; artist: string }
}
export type Restaurant = { id: string; cityId: string; name: string; lat: number; lon: number; cuisine: string[]; hours: string; diet: string[]; wheelchair?: string; website?: string; reservation?: string }
export type Rates = { base: 'USD'; date: string; source: Source; rates: Record<string, number> }

/** Something chosen in the marketplace: a bundled place, or a listing or tour from another source. */
export const Choice = z.object({ cityId: id, title: z.string().min(1).max(160), placeId: id.optional(), lat: lat.optional(), lon: lon.optional(), url: httpUrl.max(600).optional(), minutes: z.number().int().min(5).max(1440).default(90), category: z.string().max(40).default('custom'), cost: Money.optional() })
export type Choice = z.infer<typeof Choice>
