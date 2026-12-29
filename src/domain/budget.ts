import { convert, sum, times, usd } from './money.ts'
import { standing } from './providers.ts'
import { dayCount, flightOutdated, flightTerms, hops, stayTerms, stopSchedule } from './trip.ts'
import type { Money, Msg, Rates, Standing, StayOffer, Trip } from './types.ts'
import { city } from './world.ts'

export type Line = {
  id: string; category: string; label: Msg; money: Money; original: Money; dataType: Standing
  state: 'estimated' | 'confirmed'; paid: boolean; stopId?: string; unknown?: Msg
}
export type Budget = {
  currency: string; lines: Line[]; total: Money; subtotal: Money; contingency: Money; confirmed: Money; paid: Money; remaining: Money
  perPerson: Money; perDay: Money; byCategory: [string, Money][]; byStop: [string, Money][]; exposure: [string, Money][]; unknowns: Msg[]
  /** The part of the subtotal that somebody quoted or paid. The rest is ATLAS's estimate. */
  real: Money
}

/** ATLAS planning allowances in USD per visit, not ticket prices. */
const VISIT: Record<string, number> = { museum: 16, 'theme park': 80, zoo: 24, aquarium: 26, palace: 14, castle: 14, 'historic site': 12, temple: 5, viewpoint: 16, garden: 6, theatre: 40, 'opera house': 45 }
export const visitAllowance = (category: string, fee?: string): number => (fee === 'no' ? 0 : (VISIT[category] ?? 0))
export const rooms = (stay: StayOffer, guests: number) => Math.ceil(guests / stay.capacity)

export function budget(trip: Trip, rates: Rates): Budget {
  const cur = trip.budget.currency, party = trip.travelers.length
  const lines: Line[] = []
  const add = (l: Omit<Line, 'money' | 'paid'>) => lines.push({ ...l, money: convert(l.original, cur, rates), paid: trip.paid.includes(l.id) })
  if (trip.flight) add({ id: 'flight', category: 'flights', label: ['Flights for {n}', { n: party }], original: trip.flight.price, dataType: flightOutdated(trip) ? 'expired' : standing(trip.flight, flightTerms(trip)), state: 'estimated' })
  if (trip.flight?.bags === 0) lines.push({ id: 'bag-note', category: 'baggage', label: ['Checked baggage'], original: usd(0), money: { amount: 0, currency: cur }, dataType: 'unknown', state: 'estimated', paid: false, unknown: ['No checked bag in this fare; the airline fee is unknown'] })
  const sched = stopSchedule(trip)
  trip.stops.forEach((s, i) => {
    const c = city(s.cityId)
    if (s.stay) {
      const n = rooms(s.stay, party) * s.nights
      add({ id: `stay-${s.id}`, category: 'accommodation', stopId: s.id, label: ['{name}, {n} nights', { name: s.stay.name, n: s.nights }], original: times(s.stay.nightly, n), dataType: standing(s.stay, stayTerms(trip, sched[i])), state: 'estimated', unknown: s.stay.mandatoryFees ? undefined : ['Local taxes and fees are unknown for {name}', { name: s.stay.name }] })
      if (s.stay.mandatoryFees?.amount) add({ id: `fees-${s.id}`, category: 'fees', stopId: s.id, label: ['Mandatory stay fees, {city}', { city: c.name }], original: times(s.stay.mandatoryFees, n), dataType: standing(s.stay, stayTerms(trip, sched[i])), state: 'estimated' })
    } else lines.push({ id: `stay-${s.id}`, category: 'accommodation', stopId: s.id, label: ['No accommodation chosen in {city}', { city: c.name }], original: usd(0), money: { amount: 0, currency: cur }, dataType: 'unknown', state: 'estimated', paid: false, unknown: ['Accommodation in {city} is not chosen, so it is missing from the total', { city: c.name }] })
    // Travel days count half for food: the arrival and departure days are partly spent in transit
    add({ id: `food-${s.id}`, category: 'food', stopId: s.id, label: ['Food in {city}', { city: c.name }], original: usd((c.food * party * trip.foodLevel * (s.nights + (i === trip.stops.length - 1 ? 0.5 : 0))) / 100), dataType: 'estimated', state: 'estimated' })
    if (!trip.road) {
      const days = new Map<number, number>()
      for (const h of hops(trip, s.id)) days.set(h.day, (days.get(h.day) ?? 0) + h.cents)
      const planned = [...days.values()].reduce((a, b) => a + b, 0), empty = Math.max(0, s.nights - days.size)
      add({ id: `local-${s.id}`, category: 'ground transport', stopId: s.id, label: ['Getting around {city}', { city: c.name }], original: { amount: planned * party + empty * c.transit * 100 * party, currency: 'USD' }, dataType: 'estimated', state: 'estimated' })
    }
    const airportHops = trip.flight && (i === 0 ? 1 : 0) + (i === trip.stops.length - 1 && trip.returnHome ? 1 : 0)
    if (airportHops) add({ id: `transfer-${s.id}`, category: 'airport transfers', stopId: s.id, label: ['Airport transfers, {city}', { city: c.name }], original: usd(Math.max(6, c.transit * 2) * airportHops * party), dataType: 'estimated', state: 'estimated' })
    const leg = trip.legs[i]
    // The time of a ground leg can be measured or scheduled; its price is always an ATLAS estimate
    if (leg && !trip.road) add({ id: `leg-${s.id}`, category: 'ground transport', stopId: s.id, label: ['{a} to {b}', { a: c.name, b: city(trip.stops[i + 1].cityId).name }], original: times(leg.price, leg.perPerson ? party : 1), dataType: leg.mode === 'flight' ? leg.source.dataType : 'estimated', state: 'estimated' })
  })
  for (const i of trip.items) if (i.cost && i.costBasis !== 'food') {
    add({ id: `item-${i.id}`, category: 'activities', stopId: i.stopId, label: [i.title], original: times(i.cost, party), dataType: i.costBasis === 'user' ? 'user' : i.costBasis === 'quote' ? 'cached' : 'estimated', state: i.status === 'confirmed' ? 'confirmed' : 'estimated' })
  }
  // One line for all of them: their price is not known, so it is said and never counted as free
  const open = trip.items.filter((i) => !i.cost && i.costBasis === 'unknown')
  if (open.length) lines.push({ id: 'items-unknown', category: 'activities', label: ['Activities with no known price'], original: usd(0), money: { amount: 0, currency: cur }, dataType: 'unknown', state: 'estimated', paid: false, unknown: [open.length === 1 ? 'The price of {list} is unknown' : '{n} activities have no known price: {list}', { n: open.length, list: open.map((i) => i.title).join(', ') }] })
  if (trip.road) {
    const r = trip.road, km = trip.legs.reduce((s, l) => s + l.km, 0), nights = trip.stops.reduce((s, x) => s + x.nights, 0)
    add({ id: 'fuel', category: r.fuel === 'electric' ? 'charging' : 'fuel', label: ['{km} km at {rate} per 100 km', { km: Math.round(km), rate: `${r.per100km} ${r.fuel === 'electric' ? 'kWh' : 'L'}` }], original: times(r.fuelPrice, (km * r.per100km) / 100), dataType: 'estimated', state: 'estimated' })
    if (r.vehicle === 'rental') add({ id: 'rental', category: 'rental car', label: ['Rental car, {n} days', { n: nights }], original: times(r.rentalPerDay, nights), dataType: 'estimated', state: 'estimated' })
    add({ id: 'parking', category: 'parking', label: ['Parking, {n} nights', { n: nights }], original: times(r.parkingPerNight, nights), dataType: 'estimated', state: 'estimated' })
    lines.push({ id: 'tolls', category: 'tolls', label: ['Tolls and vignettes'], original: usd(0), money: { amount: 0, currency: cur }, dataType: 'unknown', state: 'estimated', paid: false, unknown: ['Toll and vignette costs are unknown: no toll price source is connected'] })
  }
  const nightsTotal = sched.reduce((s, x) => s + x.nights, 0), days = dayCount(trip)
  for (const e of trip.expenses) {
    add({ id: `x-${e.id}`, category: e.category, label: [e.label], original: times(e.amount, (e.scope === 'person' ? party : 1) * (e.every === 'day' ? days : e.every === 'night' ? nightsTotal : 1)), dataType: 'user', state: e.paid ? 'confirmed' : 'estimated' })
    if (e.paid) lines.at(-1)!.paid = true
  }
  // A paid line is by definition no longer an estimate
  for (const l of lines) if (l.paid) l.state = 'confirmed'

  const total = (ls: Line[]) => sum(ls.map((l) => l.money), cur)
  const group = (key: (l: Line) => string | undefined): [string, Money][] => [...Map.groupBy(lines.filter((l) => key(l) !== undefined), (l) => key(l)!)].map(([k, ls]): [string, Money] => [k, total(ls)]).filter(([, m]) => m.amount).sort((a, b) => b[1].amount - a[1].amount)
  const real = total(lines.filter((l) => l.paid || ['live', 'cached', 'user'].includes(l.dataType)))
  const subtotal = total(lines), contingency = times(subtotal, trip.contingencyPct / 100)
  const all = sum([subtotal, contingency], cur)
  return {
    currency: cur, lines, real, subtotal, contingency, total: all, confirmed: total(lines.filter((l) => l.state === 'confirmed')), paid: total(lines.filter((l) => l.paid)),
    remaining: { currency: cur, amount: trip.budget.amount - all.amount }, perPerson: times(all, 1 / party), perDay: times(all, 1 / Math.max(1, days)),
    byCategory: group((l) => l.category), byStop: group((l) => l.stopId),
    exposure: [...Map.groupBy(lines, (l) => l.original.currency)].map(([k, ls]): [string, Money] => [k, total(ls)]).filter(([, m]) => m.amount), unknowns: lines.flatMap((l) => (l.unknown ? [l.unknown] : [])),
  }
}
