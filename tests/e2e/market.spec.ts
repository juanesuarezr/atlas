import { button, expect, japan, mode, saved, tab, test } from './base.ts'

test('the header is never covered, and prices follow the country of the visitor', async ({ page, browser }) => {
  await page.goto('/'); await mode(page, 'Explore')
  const top = (await page.locator('.top').boundingBox())!, panel = (await page.locator('.panel').boundingBox())!
  expect(panel.y).toBeGreaterThanOrEqual(top.y + top.height - 1)
  // A first visit with nothing saved, from a phone or computer set to Colombia
  const fresh = await (await browser.newContext({ locale: 'es-CO', timezoneId: 'America/Bogota' })).newPage()
  await fresh.goto('/'); await expect(fresh.getByLabel('Moneda').first()).toHaveValue('COP')
  await fresh.getByLabel('Moneda').first().selectOption('EUR'); await fresh.waitForTimeout(500); await fresh.reload()
  await expect(fresh.getByLabel('Moneda').first()).toHaveValue('EUR'); await fresh.context().close()
})

test('a route put together in the marketplace becomes a trip with the chosen plans', async ({ page }) => {
  await page.goto('/'); await mode(page, 'Explore')
  await page.getByRole('searchbox', { name: 'City or country' }).fill('peru'); await expect(page.locator('.cards button')).toHaveCount(2)
  await page.locator('.cards button', { hasText: 'Lima' }).click()
  await expect(page.getByRole('heading', { name: 'Lima' })).toBeVisible()
  const first = page.locator('.listing > li').first(), title = await first.locator('.title').innerText()
  await first.locator('.add').click(); await expect(first).toHaveClass(/on/)
  await button(page, 'Food').click(); await expect(page.locator('.listing > li').first()).toBeVisible()
  await button(page, 'Tours').click()
  for (const a of await page.locator('.outside a').all()) { expect(await a.getAttribute('href')).toMatch(/^https:\/\//); expect(await a.getAttribute('rel')).toContain('noopener') }
  await button(page, 'Destinations').click(); await page.locator('.cards button', { hasText: 'Cusco' }).click()
  await button(page, 'Add to my route').click(); await button(page, 'Getting there').click()
  await expect(page.locator('.ways li').first()).toContainText('Recommended')
  await button(page, 'See my route').click(); await expect(page.locator('.route-draft > li')).toHaveCount(2)
  await expect(page.locator('.way').first()).toContainText('to Cusco')
  await button(page, 'Build this trip').click(); await expect(page.locator('.stops .stop')).toHaveCount(2)
  expect((await saved(page)).items.map((i: { title: string }) => i.title)).toContain(title)
})

test('a ready route between countries can be opened, and its departures chosen', async ({ page }) => {
  const at = (h: string) => `2027-01-12T${h}:00Z`, stop = (name: string) => ({ from: name, until: name })
  await page.route('**/api/transit', (r) => r.fulfill({ json: { shifted: '2027-01-12', source: { provider: 'Transitous', retrievedAt: at('00:00'), dataType: 'cached' }, list: [{ depart: at('08:00'), arrive: at('11:00'), minutes: 180, transfers: 0, mode: 'train', path: [[-3.7, 40.4], [2.1, 41.3]], rides: [{ mode: 'HIGHSPEED_RAIL', name: 'AVE 1', to: 'Barcelona', agency: 'Renfe', ...stop('Madrid'), depart: at('08:00'), arrive: at('11:00'), minutes: 180 }] }] } }))
  await page.goto('/'); await mode(page, 'Explore'); await button(page, 'Routes between countries').click()
  await page.locator('.routes button', { hasText: 'Great capitals of Europe' }).click(); await button(page, 'Build this trip').click()
  await expect(page.locator('.stops .stop')).toHaveCount(5)
  await button(page, /How to get to Barcelona/).click(); await button(page, 'See real departures').click()
  await expect(page.getByText(/is not published yet/)).toBeVisible()
  await page.locator('.rides').getByRole('button', { name: 'Choose' }).click()
  expect((await saved(page)).legs[0]).toMatchObject({ mode: 'train', minutes: 180, departMin: 540, note: 'AVE 1 (Renfe)', source: { provider: 'Transitous', dataType: 'cached' } })
})

test('a booking file stays with the activity in this browser', async ({ page }) => {
  await page.goto('/'); await mode(page, 'Explore'); await button(page, 'Routes between countries').click(); await page.locator('.routes button').first().click(); await button(page, 'Build this trip').click()
  await tab(page, 'Prepare')
  await page.locator('.files input[type=file]').setInputFiles({ name: 'hotel.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
  await expect(page.getByRole('button', { name: 'hotel.pdf', exact: true })).toBeVisible()
  await page.locator('.files input[type=file]').setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<script>1</script>') })
  await expect(page.getByRole('alert')).toContainText('PDF or an image')
  await saved(page); await page.reload(); await tab(page, 'Prepare'); await expect(page.getByRole('button', { name: 'hotel.pdf', exact: true })).toBeVisible()
})

test('the sections explain themselves without a trip, and lead back to the last one', async ({ page }) => {
  await page.goto('/'); await mode(page, 'Budget'); await expect(page.locator('.notice')).toContainText('You have no trip yet')
  await japan(page); await button(page, 'Your trips').click(); await button(page, 'Start a new trip').click()
  await mode(page, 'Budget'); await expect(page.locator('.total')).toBeVisible()
  await mode(page, 'Plan'); await expect(page.locator('.stops .stop')).toHaveCount(3)
})
