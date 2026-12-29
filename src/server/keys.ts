import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogle } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, type LanguageModel } from 'ai'

// Shared by the server and the page, so nothing here may touch files or the environment
export type Owner = 'anthropic' | 'openai' | 'google'
export const MODELS: Record<Owner, string> = { anthropic: 'claude-opus-5-6', openai: 'gpt-6.2-sol', google: 'gemini-3.6-flash' }
export const NAMES: Record<Owner, string> = { anthropic: 'Claude', openai: 'ChatGPT', google: 'Gemini' }

/** Whose key this is, from its shape. Sign-in tokens of a Claude plan (sk-ant-oat) are refused: Anthropic does not let other apps use them. */
export function keyOwner(key: string): Owner | null {
  if (!/^[\w.-]{20,400}$/.test(key)) return null
  return key.startsWith('sk-ant-api') ? 'anthropic' : /^sk-(ant|or)-/.test(key) ? null : key.startsWith('sk-') ? 'openai' : /^(AIza|AQ\.)/.test(key) ? 'google' : null
}

/** Google's free models are often full or hang. A busy one is left for its lighter sibling, and stays left for ten minutes. */
const SPARE = 'gemini-3.5-flash-lite'
let busyUntil = 0
export const orSpare = (first: string, waitMs = 20_000, get: typeof fetch = (...a) => fetch(...a)): typeof fetch => async (url, init) => {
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

export function modelOf(owner: Owner, apiKey: string | undefined, name = MODELS[owner], inPage = false): LanguageModel {
  if (owner === 'anthropic') return createAnthropic({ apiKey, headers: inPage ? { 'anthropic-dangerous-direct-browser-access': 'true' } : undefined })(name)
  if (owner === 'google') return createGoogle({ apiKey, fetch: name === MODELS.google ? orSpare(name) : undefined })(name)
  return createOpenAI({ apiKey })(name)
}

export type Check = (m: LanguageModel) => Promise<unknown>
const hello: Check = (m) => generateText({ model: m, prompt: 'Reply with OK', maxOutputTokens: 200, maxRetries: 0, abortSignal: AbortSignal.timeout(50_000) })
/** Proves that a key works. Returns why not, in words for the traveller. */
export async function whyNot(m: LanguageModel, check = hello): Promise<string | null> {
  try { await check(m); return null } catch (e) {
    const { statusCode, message } = e as { statusCode?: number; message: string }
    if (statusCode === 429 || statusCode === 402 || /credit|quota|billing/i.test(message)) return 'The key is right, but that account has no credit or quota left.'
    return statusCode && statusCode < 500 ? 'The provider did not accept that key.' : 'The provider is not answering right now, so the key was not saved. Try again in a moment.'
  }
}
/** What to tell the traveller when a question fails half way. */
export function failure(e: unknown): string {
  const status = ((e as { lastError?: { statusCode?: number } }).lastError ?? (e as { statusCode?: number }))?.statusCode
  return status === 503 ? 'That AI is full right now. Your trip was not changed. Try again in a minute, or pick another one.' : status === 429 ? 'Your AI plan reached its usage limit. Your trip was not changed.' : 'The AI model did not answer. Your trip was not changed.'
}
