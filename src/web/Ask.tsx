import { ArrowUp, Compass, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { editIdeas, EXAMPLES, IDEAS } from '../domain/planner.ts'
import { city } from '../domain/world.ts'
import type { Msg, Trip } from '../domain/types.ts'
import { format } from '../domain/money.ts'
import { moneyLocale, t } from './i18n.ts'
import { aiName, approve, ask, browse, keepScenario, set, stopAgent, useAtlas, useTrip } from './store.ts'
import { Button, cls, Text } from './ui.tsx'

/** What the agent is doing, said once and only while it works. */
const DOING: [RegExp, string][] = [[/Flight/, 'Searching available flight offers'], [/Accommodation|Stay/, 'Comparing accommodation costs'], [/calculate|compareTransp/, 'Calculating travel times'], [/searchDest/, 'Evaluating destination alternatives'], [/^search/, 'Looking for places'], [/Budget/, 'Reading your budget'], [/^check/, 'Checking itinerary constraints'], [/State/, 'Reading your trip'], [/./, 'Preparing the changes']]

/** What a new trip really contains, read from the trip and not from what the model says about it. */
const summary = (x: Trip): Msg[] => [[x.stops.map((s) => city(s.cityId).name).join(' → ')], ['Dates: {start}, {n} days', { start: x.start, n: x.days }], [x.travelers.length === 1 ? '1 traveller' : '{n} travellers', { n: x.travelers.length }], ['Budget of {x}', { x: format(x.budget, moneyLocale()) }]]

/** Changes shown before the rest is folded, never to hide a single one. */
const seen = (n: number) => (n > 6 ? 5 : n)

export function Ask({ welcome }: { welcome: boolean }) {
  const { chat, thinking, proposal, status } = useAtlas(), ai = useAtlas(aiName), trip = useTrip(), [text, setText] = useState(''), [open, setOpen] = useState(true), log = useRef<HTMLDivElement>(null)
  const send = (v: string) => { if (!v.trim() || thinking) return; setText(''); setOpen(true); void ask(v.trim()) }
  useEffect(() => { const l = log.current, q = l?.querySelectorAll<HTMLElement>('.user'); if (l && q?.length) l.scrollTo({ top: q[q.length - 1].offsetTop - l.offsetTop - 13 }) }, [chat, open])
  return <section className={cls('ask-bar', welcome && 'welcome')} aria-label={t('Ask ATLAS')}>
    {welcome && <h1>{t('Where do you want to go?')}</h1>}
    {proposal && <div className="proposal" role="status"><strong>{proposal.shared ? t('Someone shared this trip with you') : proposal.isNew ? t('A new trip is ready to review') : t('Proposed changes')}</strong><ul>{(proposal.isNew ? summary(proposal.trip) : proposal.changes.slice(0, seen(proposal.changes.length))).map((m, i) => <li key={i}><Text m={m} /></li>)}{!proposal.isNew && !proposal.changes.length && <li>{t('Nothing visible changes')}</li>}</ul>{!proposal.isNew && proposal.changes.length > seen(proposal.changes.length) && <details><summary>{t('{n} more changes', { n: proposal.changes.length - seen(proposal.changes.length) })}</summary><ul>{proposal.changes.slice(seen(proposal.changes.length)).map((m, i) => <li key={i}><Text m={m} /></li>)}</ul></details>}{!!proposal.unread?.length && <p className="bad">{t('Not used from your text: {x}', { x: proposal.unread.join(', ') })}</p>}<div className="row"><Button kind="primary" onClick={approve}>{proposal.shared ? t('Save to my trips') : t('Apply')}</Button>{!proposal.isNew && <Button onClick={keepScenario}>{t('Keep as a scenario')}</Button>}<Button onClick={() => set({ proposal: null, front: 'panel' })}>{t('Discard')}</Button></div></div>}
    {open && !!chat.length && <div className="chat" ref={log} aria-live="polite">{chat.slice(-8).map((m) => <div key={m.id} className={m.role}>{m.role === 'user' ? <p>{m.text}</p> : (m.text ? <p>{t(m.text)}</p> : <p className="loading">{t(m.tools.length ? DOING.find(([r]) => r.test(m.tools.at(-1)!.name))![1] : 'Working')}</p>)}</div>)}<Button className="close" onClick={() => setOpen(false)}>{t('Hide')}</Button></div>}
    <form onSubmit={(e) => { e.preventDefault(); send(text) }}>
      <label className="sr" htmlFor="ask">{t('Describe a trip or a change')}</label>
      <textarea id="ask" rows={welcome ? 2 : 1} maxLength={2000} value={text} placeholder={welcome ? t('Two weeks in Japan with $3,500, great food, from Bogotá') : trip ? t('Change something: {x}', { x: editIdeas(trip).slice(0, 3).map((m) => t(...m)).join(', ') }) : t('Describe a trip')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }} />
      {thinking ? <button type="button" className="send" aria-label={t('Stop')} onClick={stopAgent}><Square size={16} /></button> : <button type="submit" className="send" aria-label={t('Send')} disabled={!text.trim()}><ArrowUp size={18} /></button>}
    </form>
    {welcome && !chat.length && <><Button className="look" onClick={browse}><Compass size={17} aria-hidden /> {t('See destinations')}</Button><ul className="ideas">{IDEAS.map((i) => <li key={i}><button type="button" onClick={() => send(t(i))}>{t(i)}</button></li>)}</ul><p className="samples">{t('Or open a sample:')} {EXAMPLES.map((e) => <button type="button" key={e.name} onClick={() => send(e.prompt)}>{t(e.name)}</button>)}</p></>}
    <p className="engine">{ai ? t('You are talking to {x}.', { x: t(ai) }) : t('Simple planner, no AI.')} <button type="button" onClick={() => set({ connecting: true })}>{ai ? t('Change') : t('Connect an AI')}</button>{status?.public && <> <a href="/privacy.html">{t('Privacy and terms')}</a></>}</p>
  </section>
}
