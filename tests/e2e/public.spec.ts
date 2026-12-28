import AxeBuilder from '@axe-core/playwright'
import { button, expect, japan, test } from './base.ts'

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
  await button(page, 'Settings and connections').click(); await expect(page.locator('dialog')).toContainText('Currency'); await expect(page.locator('dialog')).not.toContainText(/Connections|Diagnostics|\.env|Connect an AI/); await page.keyboard.press('Escape')
  await page.locator('#ask').fill('10 days in Rome and Florence from Bogotá with $3,000'); await page.keyboard.press('Enter')
  await expect(button(page, 'Build this trip')).toBeVisible()
})

test('the privacy page is readable without scripts', async ({ page }) => {
  await page.goto('/privacy.html'); await expect(page.locator('h1').first()).toHaveText('Privacidad y condiciones')
  expect(await page.locator('script').count()).toBe(0)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([])
})
