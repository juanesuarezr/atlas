import { FileText, Paperclip, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { drop, filesOf, keep, MAX_BYTES, type Kept } from '../files.ts'
import { t } from '../i18n.ts'
import { say } from '../store.ts'
import { Button, Icon } from '../ui.tsx'

/** Only formats a browser shows without running anything from inside them. */
const SAFE = /^(application\/pdf|image\/(png|jpeg|webp|heic|gif))$/
export function Files({ owner, canAdd = true }: { owner: string; canAdd?: boolean }) {
  const [list, setList] = useState<Kept[]>([]), input = useRef<HTMLInputElement>(null)
  const load = useCallback(() => filesOf(owner).then(setList).catch(() => {}), [owner])
  useEffect(() => { void load() }, [load])
  const add = async (f?: File) => {
    if (!f) return
    if (!SAFE.test(f.type) || f.size > MAX_BYTES) return say('Use a PDF or an image of up to 15 MB.', { bad: true })
    try { await keep(owner, f); await load() } catch { say('The file could not be saved in this browser.', { bad: true }) }
  }
  const view = (f: Kept) => { const url = URL.createObjectURL(f.data); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000) }
  if (!canAdd && !list.length) return null
  return <div className="files">
    {!!list.length && <ul className="lines">{list.map((f) => <li key={f.id}><button type="button" className="link row" onClick={() => view(f)}><FileText size={14} aria-hidden /> {f.name}</button><Icon label={t('Remove {x}', { x: f.name })} onClick={() => void drop(f.id).then(load)}><Trash2 size={14} /></Icon></li>)}</ul>}
    {canAdd && <><Button onClick={() => input.current?.click()}><Paperclip size={14} aria-hidden /> {t('Attach a booking')}</Button><input ref={input} type="file" accept="application/pdf,image/*" hidden aria-label={t('Attach a booking')} onChange={(e) => { void add(e.target.files?.[0]); e.target.value = '' }} /><small>{t('Stays in this browser and is not part of exports.')}</small></>}
  </div>
}
