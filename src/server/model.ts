import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogle } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, type LanguageModel } from 'ai'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { localState, type LocalAI } from './local.ts'
import { aiDaily, publicSite } from './site.ts'

const DEFAULTS = { anthropic: 'claude-opus-5-6', openai: 'gpt-6.2-sol', google: 'gemini-3.6-flash', compatible: '' }
const LABEL = { anthropic: 'Claude', openai: 'ChatGPT', google: 'Gemini', compatible: 'your own server', 'claude-code': 'Claude', codex: 'ChatGPT' }
const KEY = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', google: 'GOOGLE_GENERATIVE_AI_API_KEY' } as const
type Provider = keyof typeof DEFAULTS

function choice(env: NodeJS.ProcessEnv): { provider: Provider; model: string } | null {
  if (publicSite(env) && !aiDaily(env)) return null
  const provider = (env.ATLAS_AI_PROVIDER || (env.ANTHROPIC_API_KEY ? 'anthropic' : env.OPENAI_API_KEY ? 'openai' : env.GOOGLE_GENERATIVE_AI_API_KEY ? 'google' : env.ATLAS_AI_BASE_URL ? 'compatible' : '')) as Provider
  if (!Object.hasOwn(DEFAULTS, provider)) return null
  const ready = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, google: env.GOOGLE_GENERATIVE_AI_API_KEY, compatible: env.ATLAS_AI_BASE_URL && env.ATLAS_AI_MODEL }[provider]
  return ready ? { provider, model: env.ATLAS_AI_MODEL || DEFAULTS[provider] } : null
}
/** Google's free models are often full or hang. A busy one is left for its lighter sibling, and stays left for ten minutes. */
const SPARE = 'gemini-3.5-flash-lite'
let busyUntil = 0
export const orSpare = (first: string, waitMs = 20_000, get: typeof fetch = fetch): typeof fetch => async (url, init) => {
  const spare = () => get(String(url).replace(`/${first}:`, `/${SPARE}:`), init)
  if (Date.now() < busyUntil) return spare()
  const slow = new AbortController(), timer = setTimeout(() => slow.abort(), waitMs)
  try {
    const r = await get(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, slow.signal]) : slow.signal })
    if (r.status !== 429 && r.status < 500) return new Response(await r.arrayBuffer(), r)
  } catch (e) { if (!slow.signal.aborted) throw e } finally { clearTimeout(timer) }
  busyUntil = Date.now() + 600_000
  return spare()
}
/** The owner's own Claude or ChatGPT plan is for the owner, never for the visitors of a public site. */
export const localAI = (env = process.env): LocalAI | null => (!publicSite(env) && (env.ATLAS_AI_PROVIDER === 'claude-code' || env.ATLAS_AI_PROVIDER === 'codex') ? env.ATLAS_AI_PROVIDER : null)

export function aiStatus(env = process.env): { ready: boolean; name: string; detail: string; provider?: Provider | LocalAI; label?: string } {
  const local = localAI(env), c = choice(env)
  if (local) return { ready: true, name: `AI agent (${LABEL[local]})`, detail: `Uses the ${local === 'codex' ? 'Codex' : 'Claude Code'} program and sign-in on this computer.`, provider: local, label: LABEL[local] }
  return c ? { ready: true, name: `AI agent (${LABEL[c.provider]})`, detail: `Model ${c.model}`, provider: c.provider, label: LABEL[c.provider] } : { ready: false, name: 'AI agent', detail: 'No model configured. Typed requests use the built-in deterministic planner.' }
}
export function model(env = process.env): LanguageModel | null {
  const c = choice(env)
  if (!c) return null
  if (c.provider === 'anthropic') return createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(c.model)
  if (c.provider === 'google') return createGoogle({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY, fetch: env.ATLAS_AI_MODEL ? undefined : orSpare(c.model) })(c.model)
  if (c.provider === 'openai') return createOpenAI({ apiKey: env.OPENAI_API_KEY })(c.model)
  return createOpenAI({ apiKey: env.OPENAI_API_KEY || 'local', baseURL: env.ATLAS_AI_BASE_URL }).chat(c.model)
}

// ---------------------------------------------------------------- connecting from the screen
/** Whose key this is, from its shape. Sign-in tokens of a Claude plan (sk-ant-oat) are refused: Anthropic does not let other apps use them. */
export function keyOwner(key: string): keyof typeof KEY | null {
  if (!/^[\w.-]{20,400}$/.test(key)) return null
  return key.startsWith('sk-ant-api') ? 'anthropic' : /^sk-(ant|or)-/.test(key) ? null : key.startsWith('sk-') ? 'openai' : /^(AIza|AQ\.)/.test(key) ? 'google' : null
}

/** Changes a few lines of .env and leaves every other line, comment and key as it was. */
export function saveEnv(values: Record<string, string>, file = process.env.ATLAS_ENV_FILE || '.env'): void {
  let text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  for (const [k, v] of Object.entries(values)) {
    const line = new RegExp(`^${k}=.*$`, 'm')
    text = line.test(text) ? text.replace(line, () => `${k}=${v}`) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${k}=${v}\n`
    process.env[k] = v
  }
  writeFileSync(file, text, { mode: 0o600 }); chmodSync(file, 0o600)
}

export type Connection = { use: LocalAI | 'none' } | { key: string }
/** Proves the choice works before saving it. Returns why not, in words for the traveller. */
export async function connect(c: Connection, check: (m: LanguageModel) => Promise<unknown> = (m) => generateText({ model: m, prompt: 'Reply with OK', maxOutputTokens: 200, maxRetries: 0, abortSignal: AbortSignal.timeout(50_000) })): Promise<string | null> {
  // A model name belongs to one provider, so it does not survive the change
  if ('use' in c) {
    if (c.use !== 'none' && await localState(c.use) !== 'ready') return 'That program is not signed in on this computer.'
    saveEnv({ ATLAS_AI_PROVIDER: c.use, ATLAS_AI_MODEL: '' }); return null
  }
  const owner = keyOwner(c.key)
  if (!owner) return 'That does not look like a Claude, OpenAI or Gemini key.'
  const values = { ATLAS_AI_PROVIDER: owner, ATLAS_AI_MODEL: '', [KEY[owner]]: c.key }
  try { await check(model(values)!) } catch (e) {
    const { statusCode, message } = e as { statusCode?: number; message: string }
    if (statusCode === 429 || statusCode === 402 || /credit|quota|billing/i.test(message)) return 'The key is right, but that account has no credit or quota left.'
    return statusCode && statusCode < 500 ? 'The provider did not accept that key.' : 'The provider is not answering right now, so the key was not saved. Try again in a moment.'
  }
  saveEnv(values); return null
}
