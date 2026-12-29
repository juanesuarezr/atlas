import { ask, button, expect, JAPAN, mode, tab, test } from './base.ts'

test('the whole plan is reachable on a small screen, with nothing cut off', async ({ page }, info) => {
  const fits = async (where: string) => { await page.waitForTimeout(500); await page.screenshot({ path: `test-results/${info.project.name}-${where}.png` }); expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where} scrolls sideways`).toBeLessThanOrEqual(0) }
  await page.goto('/'); await page.waitForTimeout(2500); await fits('welcome')
  await ask(page, JAPAN); await fits('request')
  await button(page, 'Build this trip').click(); await expect(page.locator('.stops .stop')).toHaveCount(3); await page.waitForTimeout(3000); await fits('route')
  for (const x of ['Flights', 'Stays', 'Days']) { await tab(page, x); await page.waitForTimeout(1500); await fits(x.toLowerCase()) }
  for (const m of ['Compare', 'Budget', 'Before you go', 'Travel']) { await mode(page, m); await fits(m.toLowerCase()) }
  await mode(page, 'Plan'); await tab(page, 'Route'); await button(page, 'Preview my trip').click(); await expect(page.locator('article.caption')).toBeVisible(); await page.waitForTimeout(2500); await fits('preview')
  await button(page, 'Close preview').click()
})

test('one thing fills a small screen at a time: the panel, the map or the question', async ({ page }) => {
  const go = (name: string) => page.getByRole('navigation', { name: 'Modes' }).getByRole('button', { name }).tap()
  await page.goto('/'); await expect(page.getByRole('navigation', { name: 'Modes' })).toBeHidden()
  await button(page, 'See destinations').tap(); await expect(page.locator('.cards button').first()).toBeInViewport()
  await button(page, 'Map').tap(); await expect(page.locator('.panel')).toBeHidden(); await expect(button(page, 'Zoom in')).toBeVisible()
  await page.goBack(); await expect(page.locator('.cards button').first()).toBeInViewport(); await button(page, 'Map').tap(); await expect(page.locator('.panel')).toBeHidden()
  await button(page, 'Back to the list').tap(); await expect(page.locator('.cards button').first()).toBeInViewport()
  await page.locator('.brand').tap(); await ask(page, JAPAN)
  await expect(page.getByLabel('Total budget (USD)')).toHaveValue('3,500'); await expect(button(page, 'Build this trip')).toBeInViewport()
  // Safari draws its own date field, wider and taller than the others unless told otherwise
  const box = async (field: string) => (await page.locator(`.basics ${field}`).first().boundingBox())!, date = await box('input[type=date]'), from = await box('.place input')
  expect(Math.abs(date.width - from.width)).toBeLessThanOrEqual(1); expect(Math.abs(date.height - from.height)).toBeLessThanOrEqual(1)
  await button(page, 'Build this trip').tap(); await expect(page.locator('.stops .stop')).toHaveCount(3); await expect(page.locator('.trip-head h2')).toBeInViewport()
  const section = (name: string) => page.getByRole('group', { name: 'Trip sections' }).getByRole('button', { name }).tap()
  await section('Budget')
  await page.locator('.ask-here').tap(); await expect(page.locator('#ask')).toBeFocused(); await ask(page, 'add Hiroshima'); await button(page, 'Apply').tap()
  await expect(page.locator('.scrim')).toHaveCount(0); await go('Plan'); await section('Route'); await expect(page.locator('.stops .stop')).toHaveCount(4)
})
