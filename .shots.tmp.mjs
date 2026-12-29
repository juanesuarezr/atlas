// usage: node .shots.tmp.mjs <scenario> [phone|desktop] [es|en]
import { chromium, devices } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { scenarios } from './.cache/audit/scenarios.mjs'
const [name, size = 'desktop', lang = 'es'] = process.argv.slice(2), dir = '.cache/audit/out'; mkdirSync(dir, { recursive: true })
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu'] })
const c = await b.newContext(size === 'phone' ? { ...devices['Pixel 7'], viewport: { width: 390, height: 780 }, locale: lang === 'es' ? 'es-CO' : 'en-US' } : { viewport: { width: 1440, height: 900 }, locale: lang === 'es' ? 'es-CO' : 'en-US' })
const p = await c.newPage(); p.setDefaultTimeout(9000)
p.on('pageerror', (e) => console.log('ERROR', String(e))); p.on('console', (m) => m.type() === 'error' && console.log('console', m.text()))
let n = 0; const shot = async (label) => { await p.waitForTimeout(700); const f = `${dir}/${name}-${size}-${++n}-${label}.png`; await p.screenshot({ path: f }); console.log(f) }
try { await scenarios[name](p, shot) } catch (e) { console.log(String(e).slice(0, 700)); await shot('FAIL') }
await b.close()
