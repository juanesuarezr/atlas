import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createApp } from '../../src/server/app.ts'
import { lastWords, mcp } from '../../src/server/local.ts'
import { keyOwner, orSpare } from '../../src/server/keys.ts'
import { aiStatus, connect, saveEnv } from '../../src/server/model.ts'

const GOOGLE = `AIza${'x'.repeat(35)}`, CLAUDE = `sk-ant-api03-${'y'.repeat(40)}`
let file = ''
beforeEach(() => {
  file = join(mkdtempSync(join(tmpdir(), 'atlas-')), '.env'); vi.stubEnv('ATLAS_ENV_FILE', file); vi.stubEnv('NODE_ENV', 'test')
  for (const k of ['ATLAS_AI_PROVIDER', 'ATLAS_AI_MODEL', 'ATLAS_AI_BASE_URL', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY']) vi.stubEnv(k, '')
})
afterEach(() => vi.unstubAllEnvs())

describe('connecting an AI', () => {
  test('a key is recognised by its shape, and plan sign-in tokens or line breaks are refused', () => {
    expect([CLAUDE, `sk-proj-${'z'.repeat(40)}`, GOOGLE].map(keyOwner)).toEqual(['anthropic', 'openai', 'google'])
    expect([`sk-ant-oat01-${'y'.repeat(40)}`, `sk-or-v1-${'y'.repeat(40)}`, `${GOOGLE}\nDUFFEL_ACCESS_TOKEN=stolen`, 'hello', ''].map(keyOwner)).toEqual([null, null, null, null, null])
  })
  test('saving touches only its own lines and keeps the file private', () => {
    writeFileSync(file, '# note\nDUFFEL_ACCESS_TOKEN=abc\nATLAS_AI_PROVIDER=\n# ATLAS_AI_MODEL is optional')
    saveEnv({ ATLAS_AI_PROVIDER: 'codex', ATLAS_AI_MODEL: '$& $1' })
    expect(readFileSync(file, 'utf8')).toBe('# note\nDUFFEL_ACCESS_TOKEN=abc\nATLAS_AI_PROVIDER=codex\n# ATLAS_AI_MODEL is optional\nATLAS_AI_MODEL=$& $1\n')
    expect(statSync(file).mode & 0o777).toBe(0o600)
  })
  test('a key is saved only after it worked, and disconnecting wins over a stored key', async () => {
    const refuse = (statusCode: number, message = 'no') => async () => { throw Object.assign(new Error(message), { statusCode }) }
    expect(await connect({ key: GOOGLE }, refuse(400))).toMatch(/did not accept/); expect(await connect({ key: GOOGLE }, refuse(429))).toMatch(/no credit/); expect(await connect({ key: CLAUDE }, refuse(400, 'Your credit balance is too low'))).toMatch(/no credit/)
    expect(aiStatus().ready).toBe(false)
    expect(await connect({ key: GOOGLE }, async () => 'OK')).toBeNull(); expect(aiStatus()).toMatchObject({ ready: true, label: 'Gemini' }); expect(JSON.stringify(aiStatus())).not.toContain(GOOGLE)
    expect(await connect({ use: 'none' })).toBeNull(); expect(aiStatus().ready).toBe(false)
  })
  test('a full or silent Gemini model gives way to the lighter one, but a refused key or a stop does not', async () => {
    const seen: string[] = [], url = 'https://g.example/models/big:generateContent', answer = (first: () => Promise<Response>): typeof fetch => async (u) => { seen.push(String(u).split('/').at(-1)!); return String(u).includes('/big:') ? first() : new Response('spare') }
    expect((await orSpare('big', 50, answer(async () => new Response('', { status: 403 })))(url)).status).toBe(403)
    await expect(orSpare('big', 50, answer(async () => { throw new Error('stopped') }))(url)).rejects.toThrow('stopped')
    expect(seen).toEqual(['big:generateContent', 'big:generateContent']); seen.length = 0
    const hang: typeof fetch = (u, i) => String(u).includes('/big:') ? new Promise((_, no) => i!.signal!.addEventListener('abort', () => no(new Error('aborted')))) : Promise.resolve(new Response('spare'))
    expect(await (await orSpare('big', 20, hang)(url)).text()).toBe('spare')
    await orSpare('big', 50, answer(async () => new Response('', { status: 503 })))(url); expect(seen).toEqual(['gemini-3.5-flash-lite:generateContent'])
  })
  test('the API refuses anything but a known choice or a key', async () => {
    const post = (b: unknown, headers = {}) => createApp().request('http://localhost:8000/api/ai', { method: 'POST', headers: { host: 'localhost:8000', 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) })
    expect((await post({ use: 'bash' })).status).toBe(400); expect((await post({ use: 'none', key: 'x' })).status).toBe(400); expect((await post({ key: 'hello' })).status).toBe(422)
    expect((await post({ use: 'none' }, { origin: 'https://evil.example' })).status).toBe(403)
  })
  test('trip tools answer only while their request is running', async () => {
    expect(await mcp('unknown', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'getTripState' } })).toMatchObject({ error: { message: 'This request has ended' } })
    expect(await mcp('unknown', { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
  })
  test('the closing text and failures of each program are read', () => {
    expect(lastWords('claude-code', '{"type":"result","is_error":false,"result":"Hola"}')).toEqual({ text: 'Hola', failed: false })
    expect(lastWords('claude-code', '{"type":"result","is_error":true,"result":"You\'ve hit your limit"}').failed).toBe(true)
    const said = '{"type":"item.completed","item":{"type":"agent_message","text":"Hola"}}\n'
    expect(lastWords('codex', `noise\n${said}{"type":"turn.completed"}`)).toEqual({ text: 'Hola', failed: false })
    expect(lastWords('codex', `${said}{"type":"turn.failed","error":{"message":"usage limit"}}`)).toEqual({ text: 'usage limit', failed: true }); expect(lastWords('codex', said).failed).toBe(true)
  })
})
