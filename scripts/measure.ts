// Measures the running production app (npm start) in a real browser. Prints what docs/TEST_RESULTS.md records.
import { chromium } from '@playwright/test'

const url = process.env.ATLAS_URL ?? 'http://127.0.0.1:3000'
const browser = await chromium.launch({ channel: 'chromium', args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
await page.goto(url)
await page.locator('#ask').waitFor()
await page.waitForTimeout(4000)
const load = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming, r = performance.getEntriesByType('resource') as PerformanceResourceTiming[], own = r.filter((x) => x.name.startsWith(location.origin)); return { domContentLoadedMs: Math.round(n.domContentLoadedEventEnd), firstPaintMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0), ownFiles: own.length, ownKB: Math.round(own.reduce((s, x) => s + x.encodedBodySize, 0) / 1024) } })
const frames = () => page.evaluate(() => new Promise<{ fps: number; p95FrameMs: number; worstFrameMs: number }>((done) => { const t: number[] = []; let last = performance.now(); const end = last + 4000; const f = (now: number) => { t.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else { t.sort((a, b) => a - b); done({ fps: Math.round(t.length / 4), p95FrameMs: Math.round(t[Math.floor(t.length * 0.95)]), worstFrameMs: Math.round(t.at(-1)!) }) } }; requestAnimationFrame(f) }))
const drag = async () => { await page.mouse.move(900, 300); await page.mouse.down(); for (let i = 0; i < 40; i++) { await page.mouse.move(900 - i * 12, 300 + i * 2); await page.waitForTimeout(90) } await page.mouse.up() }
const [globe] = await Promise.all([frames(), drag()])
await page.locator('#ask').fill('I want to travel from Bogotá to Japan for 15 days with a budget of $3,500. I want to visit Tokyo, Kyoto and Osaka, eat incredible food and experience Japanese culture.')
await page.locator('#ask').press('Enter')
const build = page.getByRole('button', { name: 'Build this trip' }), t0 = Date.now()
await build.click(); await page.locator('.stops .stop').nth(2).waitFor()
const buildTripMs = Date.now() - t0
const planned = await frames()
await page.getByRole('group', { name: 'Trip sections' }).getByRole('button', { name: 'Compare' }).click()
const t1 = Date.now(); await page.getByRole('button', { name: 'Find better versions' }).click(); await page.locator('.report .offers > li').first().waitFor()
const optimizeMs = Date.now() - t1
await page.getByRole('button', { name: 'Preview my trip' }).click(); await page.waitForTimeout(3000)
const preview = await frames()
const heapMB = await page.evaluate(() => Math.round((performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576))
console.log(JSON.stringify({ at: new Date().toISOString(), load, globeWhileDragging: globe, buildTripMs, planned, optimizeMs, previewFlight: preview, heapMB }, null, 1))
await browser.close()
