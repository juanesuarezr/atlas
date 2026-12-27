import { createTrip, parseRequest } from '../../src/domain/planner.ts'
import type { Item, Rates, Trip } from '../../src/domain/types.ts'
import { bundledRates } from '../../src/domain/world.ts'

export const NOW = new Date('2026-12-27T12:00:00Z')
export const JAPAN = 'I want to travel from Bogotá to Japan for 15 days with a budget of $3,500. I want to visit Tokyo, Kyoto and Osaka, eat incredible food and experience Japanese culture.'
export const rates: Rates = { ...bundledRates, rates: { ...bundledRates.rates, EUR: 0.9, JPY: 150, COP: 4000, KWD: 0.3 } }
export const plan = (text = JAPAN): Trip => createTrip(parseRequest(text, NOW), rates)
export const bare = (text = JAPAN): Trip => ({ ...plan(text), items: [] })
export const activity = (stopId: string, day: number, start: number, more: Partial<Item> = {}): Item => ({
  id: `t-${day}-${start}-${more.title ?? ''}`, stopId, day, start, minutes: 60, title: 'Walk', category: 'custom', cost: null, costBasis: 'unknown', status: 'planned', locked: false, optional: false, priority: 2, notes: '', ...more,
})
