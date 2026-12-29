import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { button, expect, japan, mode, saved, tab, test } from './base.ts'

const audit = async (page: Page, where: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect.soft(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([])
}
test('no automatic accessibility failures on any screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/'); await expect(page.locator('#ask')).toBeVisible(); await audit(page, 'welcome')
  await mode(page, 'Explore'); await expect(page.locator('.cards li').first()).toBeVisible(); await audit(page, 'explore')
  await page.locator('.cards button').first().click(); for (const x of ['What to do', 'Tours', 'Food', 'Getting there']) { await button(page, x).click(); await audit(page, `city, ${x}`) }
  await japan(page); await audit(page, 'route'); await page.locator('.stop-name').first().click(); await audit(page, 'route, open stop')
  for (const x of ['Flights', 'Stays', 'Days']) { await tab(page, x); await page.waitForTimeout(600); await audit(page, x) }
  await mode(page, 'Before you go'); await audit(page, 'prepare')
  await mode(page, 'Compare'); await button(page, 'Find better versions').click(); await button(page, 'Keep as a scenario').first().click(); await audit(page, 'compare')
  await mode(page, 'Budget'); await audit(page, 'budget'); for (const x of await page.locator('.more > summary').all()) await x.click(); await audit(page, 'budget, everything open'); await mode(page, 'Travel'); await audit(page, 'travel')
  await button(page, 'Settings and connections').click(); await page.waitForTimeout(500); await audit(page, 'settings'); await page.keyboard.press('Escape')
  await button(page, 'Your trips').click(); await audit(page, 'trips'); await page.keyboard.press('Escape')
  await button(page, 'Map layers').click(); await audit(page, 'layers')
})

test('with reduced motion nothing slides, not even for one frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/')
  expect(await page.locator('#ask').evaluate((el) => { el.style.marginLeft = '0px'; getComputedStyle(el).marginLeft; el.style.marginLeft = '50px'; return getComputedStyle(el).marginLeft })).toBe('50px')
})

test('a trip can be made and changed with the keyboard alone', async ({ page }) => {
  await page.goto('/')
  await page.locator('#ask').focus(); await page.keyboard.type('10 days in Rome and Florence from Bogotá with $3,000'); await page.keyboard.press('Enter')
  await button(page, 'Build this trip').focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.stops .stop')).toHaveCount(2)
  const was = await page.locator('.stop-name strong').first().innerText()
  await page.locator('.stop-name').first().focus(); await page.keyboard.press('Enter')
  await button(page, `Move ${was} later`).focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.stop-name strong').first()).not.toHaveText(was)
})

test('the preview works and closes with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await japan(page); await button(page, 'Preview my trip').click()
  await expect(page.locator('article.caption h2')).toBeVisible()
  await page.keyboard.press('Escape'); await expect(page.locator('article.caption')).toHaveCount(0)
})

test('the interface switches to Spanish and remembers it', async ({ page }) => {
  await japan(page)
  await button(page, 'Settings and connections').click()
  await button(page, 'Español').click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Presupuesto', exact: true })).toBeVisible()
  await saved(page); await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')
  await expect(page.getByRole('button', { name: 'Presupuesto', exact: true })).toBeVisible()
})
