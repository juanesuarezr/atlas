import type { LanguageModel } from 'ai'
import { runAgent, type AgentInput, type Emit, type Hands } from '../server/agent.ts'
import { failure, keyOwner, modelOf, NAMES, whyNot } from '../server/keys.ts'

export type OwnAI = { label: string; talk: (input: AgentInput, emit: Emit, hands: Hands, signal: AbortSignal) => Promise<void> }
/** An AI paid by the visitor. The key lives in this closure and goes only to its own company: never to ATLAS, to storage or to the state. */
export async function ownAI(key: string, check?: (m: LanguageModel) => Promise<unknown>): Promise<OwnAI | string> {
  const owner = keyOwner(key)
  if (!owner) return 'That does not look like a Claude, OpenAI or Gemini key.'
  // Its answers carry no permission for web pages to read them (checked on 29 December 2026)
  if (owner === 'openai') return 'ChatGPT keys do not work from a web page. Use a Gemini or Claude key, or run ATLAS on your computer.'
  const model = modelOf(owner, key, undefined, true), problem = await whyNot(model, check)
  return problem ?? { label: NAMES[owner], talk: async (input, emit, hands, signal) => { try { await runAgent(model, input, emit, hands, signal) } catch (e) { if (!signal.aborted) emit({ type: 'error', message: failure(e) }) } } }
}
