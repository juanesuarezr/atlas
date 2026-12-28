import { useEffect, useState } from 'react'
import type { LocalAI, LocalState } from '../../server/local.ts'
import { t } from '../i18n.ts'
import { api, refreshStatus, say, set, useAtlas } from '../store.ts'
import { Button, Dialog } from '../ui.tsx'

const PLANS: { id: LocalAI; name: string; plan: string; command: string; install: string }[] = [
  { id: 'claude-code', name: 'Claude', plan: 'With your Claude plan, through Claude Code', command: 'claude auth login', install: 'https://code.claude.com/docs/en/setup' },
  { id: 'codex', name: 'ChatGPT', plan: 'With your ChatGPT plan, through Codex', command: 'codex login', install: 'https://learn.chatgpt.com/docs/codex/cli' },
]
const KEYS: [string, string][] = [['Gemini', 'https://aistudio.google.com/apikey'], ['Claude', 'https://platform.claude.com/settings/keys'], ['ChatGPT', 'https://platform.openai.com/api-keys']]

/** Pick who answers. Nothing is stored in the browser: the local service keeps the choice and any key. */
export function Connect() {
  const ai = useAtlas((s) => s.status?.ai), [found, setFound] = useState<Record<LocalAI, LocalState> | null>(null), [byKey, setByKey] = useState(false), [key, setKey] = useState(''), [busy, setBusy] = useState(''), [problem, setProblem] = useState('')
  const look = () => { setProblem(''); void api<Record<LocalAI, LocalState>>('ai').then(setFound).catch((e: Error) => setProblem(e.message)) }
  useEffect(look, [])
  const connect = async (id: string, body: { use: string } | { key: string }) => {
    setBusy(id); setProblem('')
    try {
      const now = await api<{ ready: boolean; label?: string }>('ai', body)
      await refreshStatus(); set({ connecting: false }); say(now.ready ? t('Connected. You are talking to {x}.', { x: t(now.label!) }) : 'AI disconnected.')
    } catch (e) { setProblem((e as Error).message) } finally { setBusy('') }
  }
  const row = (name: string, detail: string, action: React.ReactNode) => <li key={name}><div><strong>{name}</strong><span>{t(detail)}</span></div>{ai?.label === name ? <em>{t('Connected')}</em> : action}</li>
  return <Dialog title={t('Connect an AI')} onClose={() => set({ connecting: false })}>
    <p className="hint">{t('Ask for changes in your own words. Your trip only changes when you press Apply.')}</p>
    <ul className="ais">
      {PLANS.map((p) => row(p.name, found?.[p.id] === 'missing' ? 'Its program is not on this computer' : found?.[p.id] === 'signed-out' ? 'Sign in first: open Terminal and run the command' : p.plan,
        !found ? <span className="hint">{t('Looking')}</span> : found[p.id] === 'ready' ? <Button kind="primary" disabled={!!busy} onClick={() => void connect(p.id, { use: p.id })}>{busy === p.id ? t('Connecting') : t('Use {x}', { x: p.name })}</Button> : found[p.id] === 'signed-out' ? <code>{p.command}</code> : <a href={p.install} target="_blank" rel="noopener noreferrer">{t('Install')}</a>))}
      {row('Gemini', 'With a free Google key', <Button aria-expanded={byKey} onClick={() => setByKey(!byKey)}>{t('Paste a key')}</Button>)}
    </ul>
    {byKey && <form className="col" onSubmit={(e) => { e.preventDefault(); if (key.trim()) void connect('key', { key: key.trim() }) }}>
      <label>{t('Key for Gemini, Claude or ChatGPT')}<input type="password" autoComplete="off" spellCheck={false} autoFocus value={key} onChange={(e) => setKey(e.target.value)} /></label>
      <p className="hint">{t('Get one:')} {KEYS.map(([name, url], i) => <span key={name}>{i > 0 && ', '}<a href={url} target="_blank" rel="noopener noreferrer">{name}</a></span>)}. {t('Claude and ChatGPT keys are billed per use. On the free Gemini plan, Google uses what you write to improve its products.')}</p>
      <Button kind="primary" type="submit" disabled={!key.trim() || !!busy}>{busy === 'key' ? t('Checking the key') : t('Connect')}</Button>
    </form>}
    {problem && <p className="bad" role="alert">{t(problem)}</p>}
    <div className="row spread">{found && Object.values(found).some((x) => x !== 'ready') && <Button kind="plain" onClick={look}>{t('Look again')}</Button>}{ai?.ready && <Button kind="plain" disabled={!!busy} onClick={() => void connect('none', { use: 'none' })}>{t('Disconnect')}</Button>}</div>
  </Dialog>
}
