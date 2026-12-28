import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { z } from 'zod'
import { COMMANDS } from '../domain/commands.ts'
import { deadline, openSession, type AgentInput, type Emit, type Search, type Session } from './agent.ts'

/**
 * Uses the Claude Code or Codex program the owner of this computer already installed and signed in to.
 * ATLAS never sees their credentials. The program gets no files, no terminal and no web: only the trip tools, over MCP.
 */
export type LocalAI = 'claude-code' | 'codex'
export type LocalState = 'ready' | 'signed-out' | 'missing'
const PROGRAM = { 'claude-code': 'claude', codex: 'codex' } as const

/** The program gets only what it needs to find its own sign-in, never the ATLAS keys. */
const KEEP = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'SHELL', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'SystemRoot', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HTTPS_PROXY', 'NODE_EXTRA_CA_CERTS']
const childEnv = () => Object.fromEntries(KEEP.filter((k) => process.env[k]).map((k) => [k, process.env[k]]))

function exec(program: string, args: string[], stdin: string, signal: AbortSignal): Promise<{ code: number | null; out: string }> {
  return new Promise((done, fail) => {
    const p = spawn(program, args, { cwd: tmpdir(), env: childEnv(), signal, stdio: ['pipe', 'pipe', 'ignore'] })
    let out = ''
    p.stdout.setEncoding('utf8').on('data', (d: string) => { if (out.length < 5_000_000) out += d })
    p.on('error', fail); p.on('close', (code) => done({ code, out }))
    p.stdin.on('error', () => {}); p.stdin.end(stdin)
  })
}

export async function localState(ai: LocalAI): Promise<LocalState> {
  try {
    const r = await exec(PROGRAM[ai], ai === 'codex' ? ['login', 'status'] : ['auth', 'status'], '', AbortSignal.timeout(10_000))
    return r.code === 0 && (ai === 'codex' || JSON.parse(r.out).loggedIn) ? 'ready' : 'signed-out'
  } catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'signed-out' }
}

// ---------------------------------------------------------------- the trip tools, served to one running request
const open = new Map<string, Session>()
const Rpc = z.object({ id: z.union([z.string(), z.number()]).optional(), method: z.string(), params: z.record(z.string(), z.unknown()).optional() })
/** The part of MCP these programs use: a handshake, the list of tools, and calls. Null means "accepted, nothing to say". */
export async function mcp(key: string, body: unknown): Promise<object | null> {
  const { id, method, params } = Rpc.parse(body), session = open.get(key)
  if (id === undefined) return null
  const answer = (result: object) => ({ jsonrpc: '2.0', id, result })
  if (!session) return { jsonrpc: '2.0', id, error: { code: -32001, message: 'This request has ended' } }
  if (method === 'initialize') return answer({ protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'atlas', version: '0.2.0' } })
  if (method === 'ping') return answer({})
  if (method === 'tools/list') return answer({ tools: Object.entries(COMMANDS).map(([name, c]) => ({ name, description: c.description, inputSchema: z.toJSONSchema(c.args, { io: 'input' }) })) })
  if (method === 'tools/call') { const result = await session.call(String(params?.name), params?.arguments) as { error?: string } | null; return answer({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: !!result?.error }) }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown method' } }
}

const command = (ai: LocalAI, url: string, instructions: string, model?: string): string[] => ai === 'claude-code'
  ? ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { atlas: { type: 'http', url } } }), '--allowedTools', 'mcp__atlas', '--permission-mode', 'dontAsk', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--system-prompt', instructions, ...(model ? ['--model', model] : [])]
  : ['exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '--sandbox', 'read-only', '--web-search', 'disabled', '--no-subagents', ...['shell_tool', 'apps', 'plugins', 'hooks', 'image_generation', 'browser_use', 'computer_use', 'in_app_browser'].flatMap((f) => ['--disable', f]),
    ...[`mcp_servers.atlas.url=${JSON.stringify(url)}`, 'mcp_servers.atlas.required=true', 'mcp_servers.atlas.default_tools_approval_mode="approve"', `developer_instructions=${JSON.stringify(instructions)}`].flatMap((x) => ['-c', x]), ...(model ? ['--model', model] : []), '-']

/** The last thing the program said, or why it stopped. */
export function lastWords(ai: LocalAI, out: string): { text: string; failed: boolean } {
  if (ai === 'claude-code') { const r = JSON.parse(out) as { result?: string; is_error?: boolean }; return { text: r.result ?? '', failed: !!r.is_error } }
  const events = out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as { type: string; message?: string; error?: { message?: string }; item?: { type: string; text?: string } })
  const bad = events.findLast((e) => e.type === 'turn.failed')
  return bad ? { text: bad.error?.message ?? '', failed: true } : { text: events.findLast((e) => e.type === 'item.completed' && e.item?.type === 'agent_message')?.item?.text ?? '', failed: !events.some((e) => e.type === 'turn.completed') }
}

/** The plan ran out, which the traveller can understand and fix. */
export class LimitError extends Error {}
export async function runLocal(ai: LocalAI, input: AgentInput, emit: Emit, search?: Search, signal?: AbortSignal): Promise<void> {
  const session = openSession(input, emit, search), key = randomUUID()
  open.set(key, session)
  try {
    const said = input.history.slice(-10).map((h) => `${h.role === 'user' ? 'Traveller' : 'You'}: ${h.text}`).join('\n\n')
    const url = `http://127.0.0.1:${process.env.API_PORT ?? 8000}/api/mcp/${key}`
    const r = await exec(PROGRAM[ai], command(ai, url, session.instructions, process.env.ATLAS_AI_MODEL), `${said ? `Conversation so far:\n${said}\n\nNew message from the traveller:\n` : ''}${input.message}`, deadline(signal))
    const { text, failed } = lastWords(ai, r.out)
    if (failed && /limit/i.test(text)) throw new LimitError(text)
    if (failed) throw new Error(`${PROGRAM[ai]}: ${text.slice(0, 300) || `exit ${r.code}`}`)
    session.finish(text)
  } finally { open.delete(key) }
}
