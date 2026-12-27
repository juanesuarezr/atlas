const DAY = 864e5
const cache = new Map<string, Intl.DateTimeFormat>()

/** Minutes east of UTC for a zone at an instant, DST included. */
export function offsetMinutes(instant: number, tz: string): number {
  let f = cache.get(tz)
  if (!f) cache.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })))
  const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, +x.value]))
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000) / 6e4)
}

/** Wall clock in a zone to UTC. A time skipped by DST moves forward; a repeated time takes the first occurrence. */
export function zonedToUtc(date: string, minutes: number, tz: string): Date {
  const wall = Date.parse(date + 'T00:00:00Z') + minutes * 6e4
  const before = offsetMinutes(wall - DAY, tz), after = offsetMinutes(wall + DAY, tz)
  const first = wall - before * 6e4
  if (offsetMinutes(first, tz) === before) return new Date(first)
  const second = wall - after * 6e4
  return new Date(offsetMinutes(second, tz) === after ? second : first)
}

export function local(instant: string | Date, tz: string): { date: string; minutes: number } {
  const t = new Date(instant).getTime()
  const w = new Date(t + offsetMinutes(t, tz) * 6e4)
  return { date: w.toISOString().slice(0, 10), minutes: w.getUTCHours() * 60 + w.getUTCMinutes() }
}

export const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10)
export const diffDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
/** Monday is 0. */
export const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7
export const clock = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const span = (m: number) => (m < 60 ? `${Math.round(m)}m` : `${Math.floor(m / 60)}h${Math.round(m % 60) ? ` ${Math.round(m % 60)}m` : ''}`)

const DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']
/**
 * Opening intervals (minutes) for a weekday from an OSM opening_hours value.
 * null means "could not be read with certainty", [] means closed that day.
 * shortcut: covers weekday and time rules only; seasonal, holiday and sunrise rules return null, adopt opening_hours.js if that matters.
 */
export function openOn(hours: string | undefined, day: number): [number, number][] | null {
  if (!hours) return null
  const raw = hours.trim().toLowerCase()
  if (raw === '24/7') return [[0, 1440]]
  let result: [number, number][] | null = null
  let last: string | null = null
  // "Mo-Fr 09:00-12:00, Sa 10:00-14:00" separates rules with a comma before a weekday name
  for (const rule of raw.split(/;|,\s*(?=(?:mo|tu|we|th|fr|sa|su)[^,;]*\d)/).map((r) => r.trim()).filter(Boolean)) {
    const m = rule.match(/^((?:(?:mo|tu|we|th|fr|sa|su|ph)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?\s*,?\s*)*)\s*(.*)$/)!
    const days = m[1].trim(), times = m[2].trim()
    if (/^ph\b[\s,]*$/.test(days)) continue
    let hit = !days
    for (const part of days.split(/[\s,]+(?!-)/).filter((x) => x && x !== 'ph')) {
      const [a, b] = part.split(/\s*-\s*/).map((d) => DAYS.indexOf(d))
      if (a < 0) return null
      hit ||= b === undefined || Number.isNaN(b) ? day === a : a <= b ? day >= a && day <= b : day >= a || day <= b
    }
    if (times === 'off' || times === 'closed') { if (hit) result = []; last = days; continue }
    const list = times.split(',').map((x) => x.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/))
    if (!times || list.some((x) => !x)) return null
    if (!hit) continue
    const slots = list.map((x) => { const s = +x![1] * 60 + +x![2], e = +x![3] * 60 + +x![4]; return [s, e <= s ? e + 1440 : e] as [number, number] })
    result = last === days && result ? [...result, ...slots] : slots
    last = days
  }
  return result ?? []
}
export const isOpen = (slots: [number, number][] | null, start: number, minutes: number) => slots === null ? null : slots.some(([a, b]) => start >= a && start + minutes <= b)
