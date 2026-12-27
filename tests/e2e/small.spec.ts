import { ask, button, expect, JAPAN, mode, tab, test } from './base.ts'

test('the whole plan is reachable on a small screen, with nothing cut off', async ({ page }, info) => {
  const fits = async (where: string) => { await page.waitForTimeout(500); await page.screenshot({ path: `test-results/${info.project.name}-${where}.png` }); expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where} scrolls sideways`).toBeLessThanOrEqual(0) }
  await page.goto('/'); await page.waitForTimeout(2500); await fits('welcome')
  await ask(page, JAPAN); await fits('request')
  await button(page, 'Build this trip').click(); await expect(page.locator('.stops .stop')).toHaveCount(3); await page.waitForTimeout(3000); await fits('route')
  for (const x of ['Flights', 'Stays', 'Days', 'Prepare']) { await tab(page, x); await page.waitForTimeout(1500); await fits(x.toLowerCase()) }
  for (const m of ['Compare', 'Budget', 'Travel']) { await mode(page, m); await fits(m.toLowerCase()) }
  await button(page, 'Preview my trip').click(); await expect(page.locator('article.caption')).toBeVisible(); await page.waitForTimeout(2500); await fits('preview')
  await button(page, 'Close preview').click()
})
