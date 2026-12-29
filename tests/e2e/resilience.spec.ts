import { ask, button, expect, JAPAN, japan, mode, saved, tab, test } from './base.ts'

test('with the API down, planning still works and says so', async ({ page }) => {
  await page.route('**/api/**', (r) => r.abort())
  await japan(page)
  await tab(page, 'Flights')
  await expect(page.locator('.offers > li').first()).toBeVisible()
  await expect(page.getByText(/ATLAS service \(failed: unavailable\)/)).toBeVisible()
  await mode(page, 'Compare'); await button(page, 'Find better versions').click()
  await expect(page.locator('.report .offers > li').first()).toBeVisible()
  await mode(page, 'Budget'); await expect(page.locator('.total strong')).toContainText('$')
})

test('a failing live provider leaves the estimates and a visible reason', async ({ page }) => {
  await page.route('**/api/flights', async (r) => { const res = await r.fetch(), j = await res.json(); await r.fulfill({ json: { ...j, reports: [{ provider: 'Duffel', ok: false, offers: 0, ms: 900, error: 'timeout' }, ...j.reports] } }) })
  await japan(page); await tab(page, 'Flights')
  await expect(page.getByText(/Duffel \(failed: timeout\)/)).toBeVisible()
  await expect(page.locator('.offers > li').first()).toBeVisible()
})

test('a failed route request changes nothing and explains itself', async ({ page }) => {
  await page.route('**/api/route', (r) => r.fulfill({ status: 502, json: { error: 'unavailable', message: 'The routing service is not answering.' } }))
  await japan(page); await tab(page, 'Days'); await page.locator('.days button').nth(2).click()
  const before = await saved(page)
  await button(page, 'Real walking route').click()
  await expect(page.getByRole('alert')).toContainText('The routing service is not answering.')
  expect(await saved(page)).toEqual(before)
})

test('missing credentials are listed plainly and nothing pretends to be live', async ({ page }) => {
  await japan(page)
  await button(page, 'Settings and connections').click()
  const d = page.locator('dialog')
  await expect(d).toContainText('Duffel'); await expect(d).toContainText('DUFFEL_ACCESS_TOKEN')
  await expect(d).toContainText('ATLAS estimates')
})

test('without WebGL the planner is still complete', async ({ page }) => {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return /webgl/.test(k) ? null : (get as (...x: unknown[]) => unknown).call(this, k, ...a) } as typeof get })
  await japan(page)
  await tab(page, 'Days'); await page.locator('.days button').nth(2).click()
  await expect(page.locator('.timeline > li').first()).toBeVisible()
  await expect(page.locator('.nogl')).toBeVisible()
})

test('damaged saved data is set aside, never deleted', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem('atlas.v1', '{"trips":[{"id":"broken"}],"activeId":"broken"}') } })
  await page.goto('/')
  await expect(page.getByText('Some saved data could not be read. A copy was kept in this browser.')).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('atlas.v1.damaged.')))).toBe(true)
})

test('a saved trip opens with no connection at all', async ({ page, context }) => {
  await japan(page); await saved(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await page.reload(); await page.waitForTimeout(2500)
  await context.setOffline(true); await page.reload()
  await expect(page.locator('.stops .stop')).toHaveCount(3)
  await mode(page, 'Travel'); await expect(page.locator('.agenda li').first()).toBeVisible()
  await expect(page.getByText('Offline: showing your saved plan')).toBeVisible()
})

test('the question can be asked before the attractions arrive, and a loss is said', async ({ page, browser }) => {
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  await page.route('**/assets/catalog-*.js', async (r) => { await held; await r.continue() })
  await page.goto('/'); await ask(page, JAPAN)
  await expect(page.locator('.panel [role=status]')).toHaveText('Loading'); release()
  await button(page, 'Build this trip').click(); await expect(page.locator('.stops .stop')).toHaveCount(3)
  const context = await browser.newContext(), other = await context.newPage(); await other.route('**/assets/catalog-*.js', (r) => r.abort())
  await other.goto('/'); await other.getByRole('navigation', { name: 'Modes' }).getByRole('button', { name: 'Explore' }).click(); await expect(other.locator('.panel [role=status]')).toContainText('Part of ATLAS could not be loaded'); await context.close()
})
