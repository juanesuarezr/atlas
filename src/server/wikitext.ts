// Reads Wikivoyage listing templates ({{do|name=...}}, {{listing|type=sleep|...}}) out of an article.
export type Listing = { type: string; name: string; text: string; url?: string; lat?: number; lon?: number; price?: string; hours?: string; edited?: string; tour?: true; score: number }

/** Templates nest, so braces are counted instead of matched with one expression. */
export function templates(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/\{\{\s*(?:see|do|eat|drink|sleep|buy|listing)\s*\|/gi)) {
    let depth = 0
    for (let i = m.index; i < text.length - 1; i++) {
      const two = text.slice(i, i + 2)
      if (two === '{{') { depth++; i++ } else if (two === '}}') { depth--; i++; if (!depth) { out.push(text.slice(m.index + 2, i - 1)); break } }
    }
  }
  return out
}
/** Splits on the pipes that belong to the template itself, not to a link or template inside it. */
export function fields(body: string): Record<string, string> {
  const parts: string[] = []
  let depth = 0, from = 0
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2)
    if (two === '{{' || two === '[[') { depth++; i++ } else if (two === '}}' || two === ']]') { depth--; i++ } else if (body[i] === '|' && !depth) { parts.push(body.slice(from, i)); from = i + 1 }
  }
  parts.push(body.slice(from))
  return { template: parts[0].trim().toLowerCase(), ...Object.fromEntries(parts.slice(1).flatMap((p) => { const k = p.indexOf('='); return k < 0 ? [] : [[p.slice(0, k).trim().toLowerCase(), p.slice(k + 1).trim()]] })) }
}
export const clean = (s: string) => s.replace(/<!--[\s\S]*?-->|<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\{\{\s*(?:\w{3}|convert|km|m|mi|ft)\s*\|([^{}|]*)(\|[^{}]*)?\}\}/gi, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^\][|]*\|)?([^\][]*)\]\]/g, '$1').replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[mn]dash;|\s*[\u2013\u2014]\s*/g, (m) => (/^[\u2013\u2014]$/.test(m) ? '-' : ', ')).replace(/&(yen|euro|pound|deg|atilde);/gi, (_, e: string) => ({ yen: '¥', euro: '€', pound: '£', deg: '°', atilde: 'ã' })[e.toLowerCase()]!).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n).replace(/[\s,.;:(]+\S*$/, '')}...`)
const TOUR = /\b(tours?|guided|excursions?|day trips?|operators?|agency|agencies|charters?|snorkel|diving|dive|rafting|safari|trek(s|king)?|cooking class|boat trips?|cruises?|paraglid|bike rental)\b/i

export function listings(text: string): Listing[] {
  return templates(text).flatMap((body) => {
    const f = fields(body), type = (f.template === 'listing' ? (f.type ?? '') : f.template).toLowerCase(), name = clean(f.name ?? ''), about = clean(f.content ?? f.description ?? '')
    if (!name || !['see', 'do', 'eat', 'drink', 'sleep', 'buy'].includes(type) || /\b(permanently )?closed\b(?! on| mon| sun| dur)/i.test(about.slice(0, 60))) return []
    const url = /^https?:\/\/[^\s"<>]+$/.test(f.url ?? '') ? f.url : undefined, lat = +(f.lat || NaN), lon = +(f.long || NaN), at = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    const tour = type === 'do' && TOUR.test(`${name} ${about}`), edited = f.lastedit?.match(/^\d{4}-\d{2}/)?.[0]
    return [{ type, name: cut(name, 90), text: cut(about, 260), ...(url && { url }), ...(at && { lat: +lat.toFixed(5), lon: +lon.toFixed(5) }), ...(f.price && { price: cut(clean(f.price), 70) }), ...(f.hours && { hours: cut(clean(f.hours), 70) }), ...(edited && { edited }), ...(tour && { tour: true as const }),
      // Checked recently, with a website and a position, is worth more than a long text
      score: (edited ? Math.max(0, +edited.slice(0, 4) - 2014) : 0) + (url ? 4 : 0) + (at ? 3 : 0) + (f.price ? 1 : 0) + Math.min(3, about.length / 120) }]
  })
}

export const LIMIT: Record<string, number> = { do: 26, eat: 18, drink: 10, sleep: 18, buy: 8 }
/** The best listings of each kind, once each, with an id. */
export function chosen<T extends Listing>(all: T[], prefix: string) {
  const seen = new Set<string>()
  return Object.keys(LIMIT).flatMap((type) => all.filter((l) => l.type === type && l.text.length > 24 && !seen.has(l.name.toLowerCase()) && !!seen.add(l.name.toLowerCase()))
    .sort((a, b) => b.score - a.score).slice(0, LIMIT[type])).map((l, i) => ({ ...l, id: `${prefix}-${i}`, score: undefined }) as Omit<T, 'score'> & { id: string })
}
