import { test as base, expect, type Page } from '@playwright/test'

export const JAPAN = 'I want to travel from Bogotá to Japan for 15 days with a budget of $3,500. I want to visit Tokyo, Kyoto and Osaka, eat incredible food and experience Japanese culture.'

/** Every test fails on an uncaught error or an unexpected console error. Failed downloads are the network's business, not ours. */
export const test = base.extend<{ watch: void }>({
  watch: [async ({ page }, use) => {
    const errors: string[] = []
    // The test clock is in Bogotá, so prices would show in pesos. Tests that check amounts read dollars.
    await page.addInitScript(() => { if (!localStorage.getItem('atlas.v1')) localStorage.setItem('atlas.v1', '{"trips":[],"activeId":null,"currency":"USD"}') })
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_|AJAXError|Cross-Origin Request Blocked/.test(m.text())) errors.push(m.text()) })
    await use()
    expect(errors, 'console errors').toEqual([])
  }, { auto: true }],
})
export { expect }

/** False only in Firefox on GitHub's machines, which have no 3D there. Anywhere else a missing globe is a failure. */
export const globe = async (page: Page) => !process.env.CI || page.context().browser()?.browserType().name() !== 'firefox' || page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
export const ask = async (page: Page, text: string) => { await page.locator('#ask').fill(text); await page.locator('#ask').press('Enter') }
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const main = (page: Page, name: string) => page.getByRole('navigation', { name: 'Modes' }).getByRole('button', { name }).click()
export const tab = (page: Page, name: string) => page.getByRole('group', { name: 'Trip sections' }).getByRole('button', { name }).click()
/** Opens a part of ATLAS by the name a traveller reads, wherever it lives. */
export const mode = async (page: Page, name: string) => {
  if (name === 'Before you go') { await main(page, 'Travel'); return page.getByRole('button', { name }).click() }
  await main(page, ['Budget', 'Compare'].includes(name) ? 'Plan' : name)
  if (['Budget', 'Compare'].includes(name)) await tab(page, name)
}
export const total = async (page: Page) => Number((await page.locator('.total strong').innerText()).replace(/[^\d]/g, ''))
/** The trip as saved in the browser, after the short saving delay. */
export const saved = async (page: Page) => { await page.waitForTimeout(400); return page.evaluate(() => { const s = JSON.parse(localStorage.getItem('atlas.v1')!); return s.trips.find((t: { id: string }) => t.id === s.activeId) }) }
export const japan = async (page: Page) => { await page.goto('/'); await ask(page, JAPAN); await button(page, 'Build this trip').click(); await expect(page.locator('.stops .stop')).toHaveCount(3) }
