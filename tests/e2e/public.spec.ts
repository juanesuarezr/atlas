import AxeBuilder from '@axe-core/playwright'
import { button, expect, japan, saved, test } from './base.ts'

test('a shared link opens as a proposal in a clean browser and is saved only when accepted', async ({ page, browser }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await japan(page); const stops = await page.locator('.stop-name strong').allInnerTexts()
  await button(page, 'Share by link').click(); await expect(page.locator('.notice')).toContainText('Link copied')
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toContain('/#trip=')
  const context = await browser.newContext(), other = await context.newPage(), sent: string[] = []
  other.on('request', (r) => { if (/#trip=|trip=/.test(r.url().split('#')[0])) sent.push(r.url()) })
  await other.goto(link); await expect(other.locator('.proposal')).toContainText('Someone shared this trip with you')
  expect(new URL(other.url()).hash).toBe(''); expect(sent).toEqual([])
  await other.waitForTimeout(500); expect(await other.evaluate(() => JSON.parse(localStorage.getItem('atlas.v1') ?? '{"trips":[]}').trips.length)).toBe(0)
  await button(other, 'Save to my trips').click(); await expect(other.locator('.stop-name strong')).toHaveText(stops)
  await other.goto('/#trip=broken'); await expect(other.locator('.notice')).toContainText('incomplete or damaged')
  await context.close()
})

test('a public site shows no owner controls, and the simple planner answers when the AI reaches its limit', async ({ page }) => {
  await page.route('**/api/status', (r) => r.fulfill({ json: { version: '0', public: true, ai: { ready: true, name: 'AI agent (Gemini)', label: 'Gemini', detail: '' }, providers: [], requests: [], cache: { entries: 0, pending: 0 } } }))
  await page.route('**/api/agent', (r) => r.fulfill({ status: 429, json: { error: 'ai-limit' } }))
  await page.goto('/'); await expect(page.locator('.engine')).toContainText('You are talking to Gemini'); await expect(page.locator('.engine a')).toHaveText('Privacy and terms')
  await button(page, 'Settings and connections').click(); await expect(page.locator('dialog')).toContainText('Currency'); await expect(page.locator('dialog')).not.toContainText(/Connections|Diagnostics|\.env/); await page.keyboard.press('Escape')
  await page.locator('#ask').fill('10 days in Rome and Florence from Bogotá with $3,000'); await page.keyboard.press('Enter')
  await expect(button(page, 'Build this trip')).toBeVisible()
})

test('the AI of the visitor answers from their own tab, and ATLAS never sees the key', async ({ page }) => {
  const KEY = `AIza${'t'.repeat(35)}`, seen: string[] = []; let turn = 0
  page.on('request', (r) => { if (r.url().startsWith('http://127.0.0.1') && `${r.url()}${r.postData() ?? ''}${JSON.stringify(r.headers())}`.includes(KEY)) seen.push(r.url()) })
  await page.route('**/api/status', (r) => r.fulfill({ json: { version: '0', public: true, ai: { ready: false, name: 'AI agent', detail: '' }, providers: [], requests: [], cache: { entries: 0, pending: 0 } } }))
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    const answer = [{ text: 'OK' }, { functionCall: { name: 'updateTripConstraints', args: { travelers: 3 } } }, { text: 'I propose three travellers.' }][turn++]
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { candidates: [{ content: { role: 'model', parts: [answer] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } } })
  })
  await japan(page)
  await button(page, 'Settings and connections').click(); await button(page, 'Connect an AI').click(); await page.getByLabel(/Key for Gemini/).fill('hello'); await button(page, 'Connect').click()
  await expect(page.locator('dialog [role=alert]')).toContainText('does not look like'); await page.getByLabel(/Key for Gemini/).fill(`sk-proj-${'x'.repeat(40)}`); await button(page, 'Connect').click(); await expect(page.locator('dialog [role=alert]')).toContainText('do not work from a web page'); await page.getByLabel(/Key for Gemini/).fill(KEY); await button(page, 'Connect').click()
  await expect(page.locator('.notice')).toContainText('You are talking to Gemini')
  await page.locator('#ask').fill('we are three'); await page.keyboard.press('Enter')
  await expect(page.locator('.proposal')).toContainText('Travellers: from 1 to 3'); await expect(page.locator('.chat')).toContainText('I propose three travellers.')
  expect((await saved(page)).travelers).toHaveLength(1); expect(seen).toEqual([])
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(KEY)
  await page.reload(); await button(page, 'Settings and connections').click(); await expect(page.locator('dialog')).toContainText('Simple planner, no AI')
})

test('the privacy page is readable without scripts', async ({ page }) => {
  await page.goto('/privacy.html'); await expect(page.locator('h1').first()).toHaveText('Privacidad y condiciones')
  expect(await page.locator('script').count()).toBe(0)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([])
})

test('the page of a ready route reads without scripts and opens that route in ATLAS', async ({ page }) => {
  await page.goto('/routes/italy-from-north-to-south/')
  await expect(page.locator('h1')).toHaveText('Italy from north to south'); await expect(page.locator('section')).toHaveCount(5); await expect(page.locator('main')).toContainText('not an offer')
  expect(await page.locator('script').count()).toBe(0); await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /^https:.*\/routes\/italy-from-north-to-south\/$/)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([])
  for (const url of ['/rutas/', '/sitemap.xml', '/robots.txt', '/og.jpg']) expect((await page.request.get(url)).status(), url).toBe(200)
  await page.locator('.go').click(); await expect(page.locator('.route-draft li')).toHaveCount(5); expect(new URL(page.url()).search).toBe('')
  await button(page, 'Build this trip').click(); await expect(page.locator('.stops .stop')).toHaveCount(5)
})
