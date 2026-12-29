import { ask, button, expect, globe, japan, mode, saved, tab, test } from './base.ts'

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
  await mode(page, 'Before you go')
  await page.locator('.files input[type=file]').setInputFiles({ name: 'hotel.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
  await expect(page.getByRole('button', { name: 'hotel.pdf', exact: true })).toBeVisible()
  await page.locator('.files input[type=file]').setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<script>1</script>') })
  await expect(page.getByRole('alert')).toContainText('PDF or an image')
  await saved(page); await page.reload(); await mode(page, 'Before you go'); await expect(page.getByRole('button', { name: 'hotel.pdf', exact: true })).toBeVisible()
})

test('the sections explain themselves without a trip, and lead back to the last one', async ({ page }) => {
  await page.goto('/'); await mode(page, 'Plan'); await expect(page.locator('.notice')).toContainText('You have no trip yet')
  await japan(page); await button(page, 'Your trips').click(); await button(page, 'Start a new trip').click()
  await mode(page, 'Budget'); await expect(page.locator('.total')).toBeVisible()
  await mode(page, 'Plan'); await expect(page.locator('.stops .stop')).toHaveCount(3)
})

test('a city ATLAS does not bring is found by name, planned and kept', async ({ page }) => {
  await page.route('**/api/places?**', (r) => r.fulfill({ json: { places: /q=(nara|Nara)/.test(r.request().url()) ? [{ name: 'Nara', region: 'Nara', cc: 'JP', lat: 34.68505, lon: 135.80486, tz: 'Asia/Tokyo', people: 367353, kind: 'city' }] : [] } }))
  await page.route('**/api/route', (r) => r.fulfill({ json: { legs: [{ minutes: 50, km: 33, path: [], hasToll: true, hasFerry: false }], source: {} } }))
  await page.route('**/api/guide?**', (r) => r.fulfill({ json: { title: 'Nara', revised: '2026-01-02', items: [{ id: 'wv-0', type: 'do', name: 'Todai-ji', text: 'Home to a large bronze Buddha.', page: 'Nara', lat: 34.689, lon: 135.8398 }] } }))
  await page.goto('/')
  await ask(page, 'From Bogotá to Tokyo and Nara for 10 days with $4,000')
  await expect(page.locator('.route-draft li')).toHaveCount(2)
  await expect(page.getByText('Nara is the one in Japan. Its costs are borrowed from')).toBeVisible()
  await button(page, 'Build this trip').click()
  await expect(page.locator('.stop-name', { hasText: 'Nara' })).toBeVisible()
  await page.locator('.stop-name', { hasText: 'Nara' }).click(); await tab(page, 'Days')
  await button(page, 'Choose from the guide of Nara').click()
  await button(page, 'Add Todai-ji').click()
  await expect.poll(async () => (await saved(page)).items.some((i: { title: string }) => i.title === 'Todai-ji')).toBe(true)
  await page.reload()
  await expect(page.locator('.stop-name', { hasText: 'Nara' })).toBeVisible()
})

test('what if adds up without touching the saved trip, and can be kept to compare', async ({ page }) => {
  await japan(page); await saved(page); const before = JSON.stringify(await saved(page))
  await mode(page, 'Compare'); await button(page, 'One more traveller').click(); await button(page, 'A week later').click()
  const box = page.locator('.proposal'); await expect(box).toContainText('Dates:'); await expect(box).toContainText('Travellers: from 1 to 2')
  expect(JSON.stringify(await saved(page))).toBe(before)
  await button(page, 'Keep as a scenario').click(); await expect(box).toBeHidden(); await expect(page.locator('.mode-compare thead th')).toHaveCount(3)
})

test('a late flight during the trip becomes a proposal, and the plan waits for a yes', async ({ page }) => {
  await japan(page); const before = (await saved(page)).flight
  await mode(page, 'Travel'); await button(page, 'Something changed?').click(); await page.getByLabel('It is late by').selectOption('1440'); await button(page, 'See the new plan').click()
  await expect(page.locator('.proposal')).toContainText('lands on'); expect((await saved(page)).flight).toEqual(before)
  await button(page, 'Apply').click(); await expect.poll(async () => (await saved(page)).flight.slices[0].segments[0].depart).not.toBe(before.slices[0].segments[0].depart)
})

test('without hotels to show, the area reached on foot from the plans is measured', async ({ page }) => {
  await page.route('**/api/isochrone', (r) => { const { at } = r.request().postDataJSON() as { at: { lat: number; lon: number } }, d = 0.0001; return r.fulfill({ json: { geojson: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[at.lon - d, at.lat - d], [at.lon + d, at.lat - d], [at.lon + d, at.lat + d], [at.lon - d, at.lat + d], [at.lon - d, at.lat - d]]] } }] } } }) })
  await japan(page); await tab(page, 'Stays'); await button(page, '20 min walk area').click()
  await expect(page.locator('.ask')).toContainText(/1 of your \d+ plans are within a 20 minute walk/); await button(page, 'Hide walking area').click(); await expect(page.locator('.ask')).not.toContainText('20 minute')
})

test('the camera can be sent where it already is', async ({ page }) => {
  await page.goto('/?debug'); test.skip(!await globe(page), 'no 3D here'); await page.waitForFunction(() => 'atlasWorld' in window)
  const at = await page.evaluate(async () => {
    const w = (window as unknown as { atlasWorld: { map: { jumpTo: (c: object) => void; getCenter: () => { lng: number }; stop: () => void }; stop: () => void; go: (c: object) => void } }).atlasWorld, c = { center: [139.7, 35.7], zoom: 11.4, pitch: 40, bearing: 0 }
    w.stop(); w.map.jumpTo(c); w.go(c); await new Promise((r) => setTimeout(r, 900)); return w.map.getCenter().lng
  })
  expect(at).toBeCloseTo(139.7, 1)
})
