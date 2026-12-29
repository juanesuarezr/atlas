import { readFile } from 'node:fs/promises'
import { ask, button, expect, globe, japan, JAPAN, mode, saved, tab, test, total } from './base.ts'

test('the whole journey, from an empty globe to an exported trip', async ({ page }) => {
  await test.step('1. open the application', async () => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Where do you want to go?' })).toBeVisible()
    await expect(page.locator(await globe(page) ? 'canvas.maplibregl-canvas' : '.nogl')).toBeVisible()
  })
  await test.step('2. explore the globe', async () => {
    if (!await globe(page)) return
    const canvas = page.locator('canvas.maplibregl-canvas')
    await page.waitForTimeout(2500)
    const before = await canvas.screenshot()
    await page.mouse.move(720, 330); await page.mouse.down(); await page.mouse.move(420, 380, { steps: 12 }); await page.mouse.up()
    await button(page, 'Zoom in').click(); await page.waitForTimeout(1200)
    expect((await canvas.screenshot()).equals(before)).toBe(false)
  })
  await test.step('3. create a trip', async () => {
    await ask(page, JAPAN)
    await expect(page.getByRole('heading', { name: 'Your request, as understood' })).toBeVisible()
    await expect(page.locator('.route-draft li')).toHaveCount(3)
    await expect(page.getByLabel('Total budget (USD)')).toHaveValue('3,500')
    await button(page, 'Build this trip').click()
    await expect(page.locator('.stops .stop')).toHaveCount(3)
  })
  await test.step('4. flights: an estimate, links to real prices, and the price found there', async () => {
    await tab(page, 'Flights')
    await expect(page.locator('.outside a').first()).toHaveAttribute('href', /^https:/)
    const before = (await saved(page)).flight
    expect(before.source.dataType).toBe('estimated')
    await page.locator('.estimates').getByRole('button', { name: 'Use', exact: true }).first().click()
    await expect.poll(async () => (await saved(page)).flight.id).not.toBe(before.id)
    await page.getByLabel('Total price (USD)').fill('1234'); await button(page, 'Save to my trip').click()
    await expect(page.getByText('Your price: $1,234')).toBeVisible()
    expect((await saved(page)).flight).toMatchObject({ price: { amount: 123400, currency: 'USD' }, source: { dataType: 'user' } })
  })
  await test.step('5. stays: a level for the budget, and the place chosen by the traveller', async () => {
    await tab(page, 'Stays')
    await expect(page.getByRole('heading', { name: 'Where should I stay?' })).toBeVisible()
    const before = (await saved(page)).stops[0].stay.id
    await page.locator('.estimates').getByRole('button', { name: 'Use', exact: true }).first().click()
    await expect.poll(async () => (await saved(page)).stops[0].stay.id).not.toBe(before)
    await page.getByLabel('Name of the place').fill('Ryokan Test'); await page.getByLabel('Price per night (USD)').fill('70'); await button(page, 'Save to my trip').click()
    await expect.poll(async () => (await saved(page)).stops[0].stay.name).toBe('Ryokan Test')
  })
  await test.step('6. select destinations', async () => {
    await tab(page, 'Route')
    const add = page.getByRole('combobox', { name: 'Add a destination' }); await add.fill('hiro'); await add.press('Enter')
    await expect(page.locator('.stops .stop')).toHaveCount(4)
    await page.locator('.stop-name', { hasText: 'Hiroshima' }).click(); await button(page, 'Remove Hiroshima').click()
    await expect(page.locator('.stops .stop')).toHaveCount(3)
  })
  await test.step('7. build the itinerary', async () => {
    await tab(page, 'Days')
    const n = (await saved(page)).items.length
    await button(page, 'Fill free time').click()
    await expect.poll(async () => (await saved(page)).items.length).toBeGreaterThanOrEqual(n)
    await page.locator('.days button').nth(2).click()
    await expect(page.locator('.timeline > li').first()).toBeVisible()
  })
  await test.step('8. modify activities', async () => {
    const first = page.locator('.timeline > li').first(), at = first.locator('time'), was = await at.innerText()
    await first.getByRole('button', { name: '30 min later' }).click()
    await expect(at).not.toHaveText(was)
    await button(page, 'Undo').click(); await expect(at).toHaveText(was)
    await button(page, 'Redo').click(); await expect(at).not.toHaveText(was)
    await button(page, 'Undo').click()
  })
  await test.step('9. detect a scheduling conflict', async () => {
    const errors = page.locator('.conflicts li.error'), already = await errors.count(), second = page.locator('.timeline > li').nth(1), start = await page.locator('.timeline > li').first().locator('time').innerText()
    await second.locator('.item-main').click()
    await second.getByLabel('Starts').fill(start)
    await expect.poll(() => errors.count()).toBeGreaterThan(already)
    await button(page, 'Undo').click()
    await expect(errors).toHaveCount(already)
  })
  await test.step('10. optimize the route', async () => {
    await mode(page, 'Compare')
    await button(page, 'Find better versions').click()
    await expect(page.locator('.report .offers > li').first()).toBeVisible()
    await expect(page.locator('.frontier circle').nth(3)).toBeVisible()
  })
  await test.step('11. compare alternatives', async () => {
    await button(page, 'Keep as a scenario').first().click()
    await expect(page.locator('table thead th')).toHaveCount(3)
    await expect(page.locator('table').getByRole('row', { name: /Estimated total/ })).toContainText('$')
  })
  await test.step('12. review and change the budget', async () => {
    await mode(page, 'Budget')
    const before = await total(page)
    await page.locator('summary', { hasText: 'Add an expense' }).click()
    await page.locator('form').getByLabel('Name').fill('Travel insurance')
    await page.locator('form').getByLabel('Amount').fill('80')
    await page.locator('form').getByRole('button', { name: 'Add' }).click()
    await expect.poll(() => total(page)).toBeGreaterThan(before)
    await page.getByLabel('Your budget').fill('2500')
    await page.getByLabel('Your budget').press('Enter')
    await expect(page.getByText('Over budget by')).toBeVisible()
    await page.getByLabel('Your budget').fill('3500')
    await page.getByLabel('Your budget').press('Enter')
  })
  await test.step('13. preview the trip', async () => {
    await button(page, 'Preview my trip').click()
    const caption = page.locator('article.caption h2')
    await expect(caption).toBeVisible()
    const first = await caption.innerText()
    await button(page, 'Next destination').click()
    await expect(caption).not.toHaveText(first)
    await button(page, 'Pause').click(); await expect(button(page, 'Play')).toBeVisible()
    await button(page, 'Close preview').click()
    await expect(page.locator('article.caption')).toHaveCount(0)
  })
  let before: { stops: unknown[]; items: unknown[]; expenses: unknown[] }
  await test.step('14. save the trip', async () => {
    await mode(page, 'Compare'); await button(page, 'Save a version now').click()
    await expect(page.locator('.versions').getByText('Saved by hand')).toBeVisible()
    before = await saved(page)
  })
  await test.step('15 and 16. reload and find the trip again', async () => {
    await page.reload()
    await expect(page.locator('.stops .stop')).toHaveCount(3)
    const after = await saved(page)
    expect(after).toEqual(before)
  })
  await test.step('16. restore the earlier version', async () => {
    await page.locator('.stop-name', { hasText: 'Osaka' }).click(); await button(page, 'Remove Osaka').click(); await expect(page.locator('.stops .stop')).toHaveCount(2)
    await mode(page, 'Compare'); await page.locator('.versions li', { hasText: 'Saved by hand' }).getByRole('button', { name: 'Restore' }).click()
    await expect.poll(async () => (await saved(page)).stops.length).toBe(3)
    expect((await saved(page)).items).toEqual(before.items)
  })
  await test.step('17. export the trip, and import it back', async () => {
    await button(page, 'Your trips').click()
    const files: Record<string, string> = {}
    for (const [name, ext] of [['ATLAS (JSON)', 'json'], ['Calendar (ICS)', 'ics'], ['Expenses (CSV)', 'csv'], ['Map (GeoJSON)', 'geojson']]) {
      const [d] = await Promise.all([page.waitForEvent('download'), button(page, name).click()])
      files[ext] = await d.path()
      expect(d.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`))
    }
    expect(await readFile(files.ics, 'utf8')).toMatch(/^BEGIN:VCALENDAR[\s\S]*BEGIN:VEVENT[\s\S]*END:VCALENDAR/)
    expect(await readFile(files.csv, 'utf8')).toContain('Travel insurance')
    expect(JSON.parse(await readFile(files.geojson, 'utf8')).features.length).toBeGreaterThan(5)
    await page.locator('dialog input[type=file]').setInputFiles({ name: 'trip.json', mimeType: 'application/json', buffer: await readFile(files.json) })
    await expect(page.getByText('Trip imported as a new copy.')).toBeVisible()
    expect((await saved(page)).items.length).toBe(before.items.length)
  })
})

test('a second, unrelated trip: two people around Europe, reordered by hand', async ({ page }) => {
  await page.goto('/')
  await ask(page, 'Two people from Madrid to Paris, Amsterdam and Berlin for 12 days with 4000 euros, museums and local food')
  await expect(page.locator('.route-draft li')).toHaveCount(3)
  await button(page, 'Build this trip').click()
  await expect(page.locator('.stops .stop')).toHaveCount(3)
  const t = await saved(page)
  expect([t.originId, t.travelers.length, t.budget]).toEqual(['madrid', 2, { amount: 400000, currency: 'EUR' }])
  const names = () => page.locator('.stops .stop-name strong').allInnerTexts(), first = await names()
  await page.locator('.stop-name').first().click(); await button(page, `Move ${first[0]} later`).click()
  expect(await names()).toEqual([first[1], first[0], first[2]])
  await mode(page, 'Budget')
  const before = await total(page)
  await tab(page, 'Route'); await page.locator('.dates').click(); await button(page, 'More: Travellers').click(); await tab(page, 'Budget')
  await expect.poll(() => total(page)).toBeGreaterThan(before)
})

test('the assistant proposes, only the traveller applies', async ({ page }) => {
  await japan(page)
  await ask(page, 'budget $4,000')
  await expect(page.locator('.proposal')).toBeVisible()
  expect((await saved(page)).budget.amount).toBe(350000)
  await button(page, 'Apply').click()
  await expect.poll(async () => (await saved(page)).budget.amount).toBe(400000)
})

test('a shorter stay shows one line to fix, never moves the chosen nights, and can be undone', async ({ page }) => {
  await japan(page); await page.locator('.stop-name').first().click()
  const less = page.getByRole('group', { name: 'Nights in Tokyo' }).getByRole('button').first(); while (await less.isEnabled()) await less.click()
  await button(page, 'Fix it for me').click(); expect((await saved(page)).stops[0].nights).toBe(1)
  const n = (await saved(page)).items.length
  await button(page, 'Remove what does not fit').click(); await expect(page.locator('.attention')).toHaveCount(0)
  expect((await saved(page)).items.length).toBeLessThan(n)
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click(); expect((await saved(page)).items.length).toBe(n)
})
test('a locked flight cannot be replaced', async ({ page }) => {
  await japan(page); await tab(page, 'Flights')
  await button(page, 'Lock the flight').click()
  await expect(page.locator('.offers > li').first()).toBeVisible()
  for (const b of await page.locator('.estimates').getByRole('button', { name: 'Use', exact: true }).all()) await expect(b).toBeDisabled()
})

test('two tabs open at once never lose a trip', async ({ page, context }) => {
  await page.goto('/'); const other = await context.newPage()
  await japan(other); const id = (await saved(other)).id
  await other.close(); await page.reload()
  await expect(page.locator('.stops .stop')).toHaveCount(3); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('atlas.v1')!).trips.map((t: { id: string }) => t.id))).toEqual([id])
})

test('Back and Forward move between the screens of ATLAS', async ({ page }) => {
  await japan(page); const id = (await saved(page)).id
  await tab(page, 'Flights'); await mode(page, 'Budget'); await expect(page.locator('.total')).toBeVisible()
  await page.goBack(); await expect(page.getByRole('heading', { name: 'Flights' })).toBeVisible()
  await page.goForward(); await expect(page.locator('.total')).toBeVisible()
  // A window closed by its own button does not come back
  await button(page, 'Settings and connections').click(); await expect(page.locator('dialog')).toBeVisible()
  await page.goBack(); await expect(page.locator('dialog')).toHaveCount(0); await expect(page.locator('.total')).toBeVisible()
  await button(page, 'Your trips').click(); await expect(page.locator('dialog')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('dialog')).toHaveCount(0); await page.waitForTimeout(200)
  await page.goBack(); await expect(page.locator('dialog')).toHaveCount(0); await expect(page.getByRole('heading', { name: 'Flights' })).toBeVisible()
  await page.goBack(); await expect(page.locator('.stops .stop')).toHaveCount(3)
  await page.goBack(); await expect(button(page, 'Build this trip')).toBeVisible()
  await page.goBack(); await expect(page.getByRole('heading', { name: 'Where do you want to go?' })).toBeVisible()
  expect((await saved(page)).id).toBe(id)
})

test('Back from a city keeps the plans chosen there', async ({ page }) => {
  await page.goto('/'); await mode(page, 'Explore')
  await page.getByRole('searchbox', { name: 'City or country' }).fill('peru'); await page.locator('.cards button', { hasText: 'Lima' }).click()
  await page.locator('.listing > li .add').first().click(); await page.goBack()
  await expect(page.locator('.cart')).toContainText('Lima'); await expect(page.locator('.cart')).toContainText('1 plan chosen')
})

test('the balance of a trip is the same in Budget and in Travel', async ({ page }) => {
  await japan(page); const left = async () => (await page.locator('dl > div', { hasText: /You have left|Budget left|Over budget by/ }).first().locator('dd').innerText())
  await mode(page, 'Budget'); const a = await left(); expect(a).toMatch(/\d/)
  await mode(page, 'Travel'); await expect(page.locator('.agenda li').first()).toBeVisible(); expect(await left()).toBe(a)
})
