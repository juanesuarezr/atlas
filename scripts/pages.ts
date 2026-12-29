// Runs after the build: one plain page per ready route, in Spanish and English, plus the site map and the tags that describe the site.
// Everything on them comes from the same data and engine as the app, so there is nothing to keep in step by hand.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import '../src/domain/catalog.ts'
import { convert, format } from '../src/domain/money.ts'
import { appeal } from '../src/domain/optimize.ts'
import { estimateRoute, ROUTES, splitNights, type Route } from '../src/domain/planner.ts'
import { addDays } from '../src/domain/time.ts'
import { bundledRates, city, cityPhoto, places } from '../src/domain/world.ts'
import es from '../src/web/es.ts'
import { CITY } from '../src/web/names.ts'

const DIST = new URL('../dist/', import.meta.url), read = (f: string) => readFileSync(new URL(f, DIST), 'utf8')
const SITE = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').match(/"ATLAS_PUBLIC_URL": "([^"]+)"/)![1]
const spanish: Record<string, [string, string]> = JSON.parse(read('places.es.json')), style = read('privacy.html').match(/<link rel="stylesheet"[^>]*>/)?.[0] ?? ''
type Lang = 'es' | 'en'
const DIR = { es: 'rutas', en: 'routes' }, HOME = 'bogota'
const words = {
  es: { all: 'Rutas listas para viajar', intro: 'Recorridos completos, con las noches en cada ciudad y cómo ir de una a otra. Ábrelos en ATLAS y cambia lo que quieras.', open: 'Abrir esta ruta en ATLAS', days: (n: number) => `${n} días`, nights: (n: number) => (n === 1 ? '1 noche' : `${n} noches`), see: 'Qué ver', cost: (x: string) => `Unos ${x} para dos personas saliendo de Bogotá, con vuelos, hoteles y comida. Es un cálculo de ATLAS, no una oferta: el precio real depende de tus fechas.`, by: { train: 'en tren', bus: 'en bus', drive: 'en carro', flight: 'en avión', ferry: 'en ferry' }, to: (m: string, x: string) => `Hasta ${x} ${m}, según ATLAS`, source: 'Lugares de Wikidata (CC0) y OpenStreetMap.', photo: 'Foto', other: 'English', desc: (r: string, c: string, d: number) => `${r}: ${c} en ${d} días. Noches por ciudad, transporte, qué ver y costo estimado.` },
  en: { all: 'Routes ready to travel', intro: 'Complete journeys, with the nights in each city and how to get from one to the next. Open them in ATLAS and change anything.', open: 'Open this route in ATLAS', days: (n: number) => `${n} days`, nights: (n: number) => (n === 1 ? '1 night' : `${n} nights`), see: 'What to see', cost: (x: string) => `About ${x} for two people from Bogotá, with flights, hotels and food. It is a calculation by ATLAS, not an offer: the real price depends on your dates.`, by: { train: 'by train', bus: 'by bus', drive: 'by car', flight: 'by plane', ferry: 'by ferry' }, to: (m: string, x: string) => `To ${x} ${m}, as ATLAS suggests`, source: 'Places from Wikidata (CC0) and OpenStreetMap.', photo: 'Photo', other: 'Español', desc: (r: string, c: string, d: number) => `${r}: ${c} in ${d} days. Nights per city, transport, what to see and estimated cost.` },
}
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const title = (r: Route, l: Lang) => (l === 'es' ? (es as Record<string, string>)[r.name] ?? r.name : r.name)
const cityName = (id: string, l: Lang) => (l === 'es' && CITY[id]) || city(id).name
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const path = (l: Lang, r?: Route) => `/${DIR[l]}/${r ? `${slug(title(r, l))}/` : ''}`

const tags = (name: string, desc: string, url: string) => `<link rel="canonical" href="${SITE}${url}" />
    <meta property="og:type" content="website" /><meta property="og:site_name" content="ATLAS" /><meta property="og:title" content="${safe(name)}" /><meta property="og:description" content="${safe(desc)}" /><meta property="og:url" content="${SITE}${url}" /><meta property="og:image" content="${SITE}/og.jpg" /><meta name="twitter:card" content="summary_large_image" />`
function page(l: Lang, name: string, desc: string, r: Route | undefined, body: string) {
  const w = words[l], twin = l === 'es' ? 'en' : 'es', html = `<!doctype html>
<html lang="${l}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0a0f12" />
    <title>${safe(name)}. ATLAS</title>
    <meta name="description" content="${safe(desc)}" />
    ${tags(name, desc, path(l, r))}
    ${(['es', 'en'] as const).map((x) => `<link rel="alternate" hreflang="${x}" href="${SITE}${path(x, r)}" />`).join('')}
    <link rel="icon" href="/icon.svg" type="image/svg+xml" />
    ${style}
    <style>
      :root { color-scheme: dark; font: 300 16px/1.6 "Geologica Variable", system-ui, sans-serif; color: #eef0ea; background: #0a0f12 }
      body { max-width: 66ch; margin: 0 auto; padding: 28px 20px 96px } nav { display: flex; justify-content: space-between; gap: 20px; margin-bottom: 52px }
      h1, h2 { font-weight: 300; line-height: 1.2; text-wrap: balance; margin: 0 } h1 { font-size: 34px } h2 { font-size: 22px } section { margin-top: 44px }
      p, ul { margin: 12px 0 0 } ul { padding-left: 20px } li { margin-top: 6px } small, .soft { color: #a3b0b0; font-size: 14px } img { display: block; width: 100%; aspect-ratio: 16 / 8; object-fit: cover; margin-top: 14px; border-radius: 6px }
      a { color: #6cc3dd; text-underline-offset: 3px } :focus-visible { outline: 2px solid #ffb454; outline-offset: 3px } .go { display: inline-block; margin-top: 22px; padding: 12px 20px; border-radius: 4px; background: #ffb454; color: #17110a; text-decoration: none }
    </style>
  </head>
  <body>
    <nav><a href="/">ATLAS</a>${r ? `<a href="${path(l)}">${w.all}</a>` : ''}<a href="${path(twin, r)}" lang="${twin}" hreflang="${twin}">${w.other}</a></nav>
    <main>
      <h1>${safe(name)}</h1>
${body}
    </main>
  </body>
</html>
`, dir = new URL(`.${path(l, r)}`, DIST)
  mkdirSync(dir, { recursive: true }); writeFileSync(new URL('index.html', dir), html)
}

// A date some months ahead, because fares and hours depend on one
const start = addDays(new Date().toISOString().slice(0, 10), 90), urls = ['/', '/privacy']
for (const l of ['es', 'en'] as const) {
  const w = words[l]
  for (const r of ROUTES) {
    const e = estimateRoute(r.cityIds, r.days, { originId: HOME, start, travelers: 2, children: 0 })!, nights = splitNights(r.cityIds, r.days - 1), names = r.cityIds.map((id) => cityName(id, l)), total = convert({ ...e.total, amount: Math.round(e.total.amount / 10000) * 10000 }, 'USD', bundledRates)
    page(l, title(r, l), w.desc(title(r, l), names.join(', '), r.days), r, `      <p>${safe(names.join(' → '))}. ${w.days(r.days)}.</p>
      <p class="soft">${safe(w.cost(`US${format(total, 'en-US')}`))}</p>
      <a class="go" href="/?route=${r.id}">${w.open}</a>
${r.cityIds.map((id, i) => {
    const photo = cityPhoto(id)?.image, top = places.filter((p) => p.cityId === id).toSorted((a, b) => appeal(b, r.interests) - appeal(a, r.interests)).slice(0, 5)
    return `      <section>
        <h2>${safe(names[i])}, ${w.nights(nights[i])}</h2>
${photo ? `        <img src="${safe(photo.url)}" alt="${safe(names[i])}" loading="lazy" /><small>${w.photo}: <a href="${safe(photo.page)}">${safe(photo.artist)}</a>, ${safe(photo.license)}</small>\n` : ''}        <p>${w.see}: ${safe(top.map((p) => (l === 'es' && spanish[p.id]?.[0]) || p.name).join(', '))}.</p>
${i < names.length - 1 ? `        <p class="soft">${safe(w.to(w.by[e.modes[i]], names[i + 1]))}.</p>\n` : ''}      </section>`
  }).join('\n')}
      <p class="soft">${w.source}</p>`)
    urls.push(path(l, r))
  }
  page(l, w.all, w.intro, undefined, `      <p>${w.intro}</p>
      <ul>${ROUTES.map((r) => `<li><a href="${path(l, r)}">${safe(title(r, l))}</a>, ${w.days(r.days)}</li>`).join('')}</ul>`)
  urls.push(path(l))
}
const home = read('index.html'), said = home.match(/name="description" content="([^"]+)"/)![1]
writeFileSync(new URL('index.html', DIST), home.replace('</title>', `</title>\n    ${tags('ATLAS', said, '/')}`))
writeFileSync(new URL('sitemap.xml', DIST), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`)
writeFileSync(new URL('robots.txt', DIST), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`${urls.length} addresses in the site map`)
