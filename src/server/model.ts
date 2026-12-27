import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogle } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import type { LanguageModel } from 'ai'

const DEFAULTS = { anthropic: 'claude-opus-5-6', openai: 'gpt-5', google: 'gemini-2.5-pro', compatible: '' }
type Provider = keyof typeof DEFAULTS

function choice(env: NodeJS.ProcessEnv): { provider: Provider; model: string } | null {
  const provider = (env.ATLAS_AI_PROVIDER || (env.ANTHROPIC_API_KEY ? 'anthropic' : env.OPENAI_API_KEY ? 'openai' : env.GOOGLE_GENERATIVE_AI_API_KEY ? 'google' : env.ATLAS_AI_BASE_URL ? 'compatible' : '')) as Provider
  if (!Object.hasOwn(DEFAULTS, provider)) return null
  const ready = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, google: env.GOOGLE_GENERATIVE_AI_API_KEY, compatible: env.ATLAS_AI_BASE_URL && env.ATLAS_AI_MODEL }[provider]
  return ready ? { provider, model: env.ATLAS_AI_MODEL || DEFAULTS[provider] } : null
}
export function aiStatus(env = process.env): { ready: boolean; name: string; detail: string } {
  const c = choice(env)
  return c ? { ready: true, name: `AI agent (${c.provider})`, detail: `Model ${c.model}` } : { ready: false, name: 'AI agent', detail: 'No model configured. Typed requests use the built-in deterministic planner.' }
}
export function model(env = process.env): LanguageModel | null {
  const c = choice(env)
  if (!c) return null
  if (c.provider === 'anthropic') return createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(c.model)
  if (c.provider === 'google') return createGoogle({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY })(c.model)
  if (c.provider === 'openai') return createOpenAI({ apiKey: env.OPENAI_API_KEY })(c.model)
  return createOpenAI({ apiKey: env.OPENAI_API_KEY || 'local', baseURL: env.ATLAS_AI_BASE_URL }).chat(c.model)
}
