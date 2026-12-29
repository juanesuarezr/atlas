import { createOpenAI } from '@ai-sdk/openai'
import type { LanguageModel } from 'ai'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { keyOwner, modelOf, MODELS, NAMES, whyNot, type Check } from './keys.ts'
import { localState, type LocalAI } from './local.ts'
import { aiDaily, publicSite } from './site.ts'

const DEFAULTS = { ...MODELS, compatible: '' }
const LABEL = { ...NAMES, compatible: 'your own server', 'claude-code': 'Claude', codex: 'ChatGPT' }
const KEY = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', google: 'GOOGLE_GENERATIVE_AI_API_KEY' } as const
type Provider = keyof typeof DEFAULTS

function choice(env: NodeJS.ProcessEnv): { provider: Provider; model: string } | null {
  if (publicSite(env) && !aiDaily(env)) return null
  const provider = (env.ATLAS_AI_PROVIDER || (env.ANTHROPIC_API_KEY ? 'anthropic' : env.OPENAI_API_KEY ? 'openai' : env.GOOGLE_GENERATIVE_AI_API_KEY ? 'google' : env.ATLAS_AI_BASE_URL ? 'compatible' : '')) as Provider
  if (!Object.hasOwn(DEFAULTS, provider)) return null
  const ready = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, google: env.GOOGLE_GENERATIVE_AI_API_KEY, compatible: env.ATLAS_AI_BASE_URL && env.ATLAS_AI_MODEL }[provider]
  return ready ? { provider, model: env.ATLAS_AI_MODEL || DEFAULTS[provider] } : null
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
  if (c.provider !== 'compatible') return modelOf(c.provider, env[KEY[c.provider]], c.model)
  return createOpenAI({ apiKey: env.OPENAI_API_KEY || 'local', baseURL: env.ATLAS_AI_BASE_URL }).chat(c.model)
}

// ---------------------------------------------------------------- connecting from the screen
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
export async function connect(c: Connection, check?: Check): Promise<string | null> {
  // A model name belongs to one provider, so it does not survive the change
  if ('use' in c) {
    if (c.use !== 'none' && await localState(c.use) !== 'ready') return 'That program is not signed in on this computer.'
    saveEnv({ ATLAS_AI_PROVIDER: c.use, ATLAS_AI_MODEL: '' }); return null
  }
  const owner = keyOwner(c.key)
  if (!owner) return 'That does not look like a Claude, OpenAI or Gemini key.'
  const values = { ATLAS_AI_PROVIDER: owner, ATLAS_AI_MODEL: '', [KEY[owner]]: c.key }
  const problem = await whyNot(modelOf(owner, c.key), check)
  if (problem) return problem
  saveEnv(values); return null
}
