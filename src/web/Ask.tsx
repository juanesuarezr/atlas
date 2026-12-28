import { ArrowUp, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { EXAMPLES } from '../domain/planner.ts'
import { city } from '../domain/world.ts'
import type { Msg, Trip } from '../domain/types.ts'
import { format } from '../domain/money.ts'
import { moneyLocale, t } from './i18n.ts'
import { approve, ask, set, stopAgent, useAtlas, useTrip } from './store.ts'
import { Button, cls, Text } from './ui.tsx'

const IDEAS = ['I want to travel from Bogotá to Japan for 15 days with a budget of $3,500. I want to visit Tokyo, Kyoto and Osaka, eat incredible food and experience Japanese culture.', 'Find warm destinations with beaches under $1,800', 'Plan a romantic trip to Italy for 10 days with $5,000', 'Find me the cheapest destinations from Bogotá in February']
const TOOL: Record<string, string> = { searchFlights: 'Searching available flight offers', searchAccommodation: 'Comparing accommodation costs', calculateTravelTime: 'Calculating travel times', searchDestinations: 'Evaluating destination alternatives', checkScheduleConflicts: 'Checking itinerary constraints', optimizeItinerary: 'Optimizing route order', getTripState: 'Reading your trip', getTripBudget: 'Reading your budget' }

/** What a new trip really contains, read from the trip and not from what the model says about it. */
const summary = (x: Trip): Msg[] => [[x.stops.map((s) => city(s.cityId).name).join(' → ')], ['Dates: {start}, {n} days', { start: x.start, n: x.days }], [x.travelers.length === 1 ? '1 traveller' : '{n} travellers', { n: x.travelers.length }], ['Budget of {x}', { x: format(x.budget, moneyLocale()) }]]

export function Ask({ welcome }: { welcome: boolean }) {
  const { chat, thinking, proposal, status } = useAtlas(), trip = useTrip(), [text, setText] = useState(''), [open, setOpen] = useState(true), log = useRef<HTMLDivElement>(null)
  const smart = !!status?.ai.ready, send = (v: string) => { if (!v.trim() || thinking) return; setText(''); setOpen(true); void ask(v.trim()) }
  useEffect(() => { log.current?.scrollTo({ top: 1e6 }) }, [chat])
  return <section className={cls('ask-bar', welcome && 'welcome')} aria-label={t('Ask ATLAS')}>
    {welcome && <h1>{t('Where do you want to go?')}</h1>}
    {proposal && <div className="proposal" role="status"><strong>{proposal.isNew ? t('A new trip is ready to review') : t('Proposed changes')}</strong><ul>{(proposal.isNew ? summary(proposal.trip) : proposal.changes).slice(0, 8).map((m, i) => <li key={i}><Text m={m} /></li>)}{!proposal.isNew && !proposal.changes.length && <li>{t('Nothing visible changes')}</li>}</ul><div className="row"><Button kind="primary" onClick={approve}>{t('Apply')}</Button><Button onClick={() => set({ proposal: null })}>{t('Discard')}</Button></div></div>}
    {open && !!chat.length && <div className="chat" ref={log} aria-live="polite">{chat.slice(-8).map((m) => <div key={m.id} className={m.role}>{m.role === 'user' ? <p>{m.text}</p> : <>{!!m.tools.length && <ul>{m.tools.map((x, i) => <li key={i} className={cls(!x.ok && 'bad')}>{t(TOOL[x.name] ?? x.name)}{x.error && `: ${x.error}`}</li>)}</ul>}{m.text ? <p>{t(m.text)}</p> : <p className="loading">{t('Working')}</p>}</>}</div>)}<Button className="close" onClick={() => setOpen(false)}>{t('Hide')}</Button></div>}
    <form onSubmit={(e) => { e.preventDefault(); send(text) }}>
      <label className="sr" htmlFor="ask">{t('Describe a trip or a change')}</label>
      <textarea id="ask" rows={welcome ? 2 : 1} maxLength={2000} value={text} placeholder={welcome ? t('Two weeks in Japan with $3,500, great food, from Bogotá') : trip ? t('Change something: add Nara, 3 people, budget $4,000') : t('Describe a trip')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }} />
      {thinking ? <button type="button" className="send" aria-label={t('Stop')} onClick={stopAgent}><Square size={16} /></button> : <button type="submit" className="send" aria-label={t('Send')} disabled={!text.trim()}><ArrowUp size={18} /></button>}
    </form>
    {welcome && <><ul className="ideas">{IDEAS.map((i) => <li key={i}><button type="button" onClick={() => send(t(i))}>{t(i)}</button></li>)}</ul><p className="samples">{t('Or open a sample:')} {EXAMPLES.map((e) => <button type="button" key={e.name} onClick={() => send(e.prompt)}>{t(e.name)}</button>)}</p></>}
    {!smart && <p className="engine">{t('Built-in planner. Add a model key in Settings for the AI agent.')}</p>}
  </section>
}
