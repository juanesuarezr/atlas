import { useEffect, useId, useMemo, useState } from 'react'
import { distanceKm } from '../../domain/geo.ts'
import { plain } from '../../domain/planner.ts'
import type { City } from '../../domain/types.ts'
import { cities, foundCities } from '../../domain/world.ts'
import type { FoundPlace } from '../../server/anywhere.ts'
import { country, t } from '../i18n.ts'
import { api, keep, useAtlas } from '../store.ts'
import { cls } from '../ui.tsx'

/** Places outside the bundled cities whose name starts like the text, asked once the typing stops. */
export function useElsewhere(text: string): FoundPlace[] {
  const lang = useAtlas((s) => s.lang), q = text.trim(), [r, setR] = useState<{ q: string; list: FoundPlace[] }>({ q: '', list: [] })
  useEffect(() => {
    if (q.length < 3) return
    const a = new AbortController(), id = setTimeout(() => void api<{ places: FoundPlace[] }>(`places?q=${encodeURIComponent(q.slice(0, 60))}&language=${lang}`, undefined, a.signal).then((x) => setR({ q, list: x.places.filter((p) => p.kind !== 'country' && !cities.some((c) => c.cc === p.cc && distanceKm(c, p) < 15)) })).catch(() => {}), 350)
    return () => { clearTimeout(id); a.abort() }
  }, [q, lang])
  return r.q === q ? r.list : []
}

type Option = { key: string; name: string; sub: string; pick: () => void | Promise<void> }
/** Any city in the world by name: the ones ATLAS knows in depth first. Before typing it suggests the nearest ones. */
export function PlaceSearch({ label, now, near, hide, whole, onPick }: { label: string; /** What is chosen today, shown until something is typed. */ now?: string; near?: City; hide?: string[]; whole?: boolean; onPick: (ids: string[]) => void }) {
  const [text, setText] = useState(''), [open, setOpen] = useState(false), [at, setAt] = useState(0), [busy, setBusy] = useState(false), box = useId(), q = plain(text.trim()), away = useElsewhere(open ? text : '')
  const own = useMemo((): Option[] => {
    const free = [...cities, ...foundCities()].filter((c) => !hide?.includes(c.id)), one = (c: City): Option => ({ key: c.id, name: c.name, sub: country(c.cc), pick: () => onPick([c.id]) })
    if (!q) return near ? free.filter((c) => c.id !== near.id).toSorted((a, b) => distanceKm(near, a) - distanceKm(near, b)).slice(0, 5).map(one) : []
    const land = whole ? [...Map.groupBy(free, (c) => c.cc)].filter(([cc, l]) => l.length > 1 && plain(country(cc)).startsWith(q)).map(([cc, l]): Option => ({ key: cc, name: t('All of {x}', { x: country(cc) }), sub: l.slice(0, 3).map((c) => c.name).join(', '), pick: () => onPick(l.slice(0, 3).map((c) => c.id)) })) : []
    const rank = (c: City) => (plain(c.name).startsWith(q) ? 0 : plain(c.name).includes(q) || c.id.includes(q) ? 1 : plain(country(c.cc)).startsWith(q) ? 2 : 9)
    return [...land, ...free.filter((c) => rank(c) < 9).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 8).map(one)]
  }, [q, near, whole, hide, onPick])
  const options = [...own, ...away.filter((p) => !own.some((o) => plain(o.name) === plain(p.name) && o.sub === country(p.cc))).slice(0, 6).map((p): Option => ({ key: `${p.lat},${p.lon}`, name: p.name, sub: [p.region, country(p.cc)].filter(Boolean).join(', '), pick: async () => { const id = await keep(p); if (id) onPick([id]) } }))]
  const choose = async (o?: Option) => { if (!o || busy) return; setBusy(true); try { await o.pick() } finally { setBusy(false); setText(''); setOpen(false); setAt(0) } }
  const shown = open && options.length > 0, on = Math.min(at, options.length - 1)
  return <div className="place" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <input type="search" role="combobox" aria-label={label} className={cls(now && 'has')} placeholder={busy ? t('Looking it up') : now ?? label} aria-expanded={shown} aria-controls={box} aria-autocomplete="list" aria-activedescendant={shown ? `${box}${on}` : undefined} autoComplete="off" maxLength={60} value={text} disabled={busy}
      onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setAt(0); setOpen(true) }}
      onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAt((on + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % Math.max(1, options.length)) } else if (e.key === 'Enter') { e.preventDefault(); void choose(options[on]) } else if (e.key === 'Escape') setOpen(false) }} />
    <ul id={box} role="listbox" aria-label={label} hidden={!shown}>{options.map((o, i) => <li key={o.key} id={`${box}${i}`} role="option" aria-selected={i === on} className={cls(i === on && 'on')} onPointerDown={(e) => e.preventDefault()} onClick={() => void choose(o)}><span>{o.name}</span><small>{o.sub}</small></li>)}</ul>
  </div>
}
