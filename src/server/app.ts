import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { streamText as streamHttp } from 'hono/streaming'
import type { LanguageModel } from 'ai'
import { z } from 'zod'
import { FlightSearch } from '../domain/providers.ts'
import { flightSearchFor } from '../domain/trip.ts'
import { FlightOffer, Trip } from '../domain/types.ts'
import { countryName } from '../domain/planner.ts'
import { bundledRates, findCity } from '../domain/world.ts'
import { runAgent } from './agent.ts'
import { LimitError, localState, mcp, runLocal } from './local.ts'
import { aiStatus, connect, localAI, model } from './model.ts'
import { cacheStats, ProviderError, recent } from './net.ts'
import { forecast, isochrone, IsochroneQuery, matrix, MatrixQuery, rates, route, RouteQuery } from './open.ts'
import { along, AlongQuery } from './along.ts'
import { findPlaces, nearbyGuide } from './anywhere.ts'
import { events } from './events.ts'
import { departures, TransitQuery } from './transit.ts'
import { tours } from './viator.ts'
import { realPrices, trivago } from './real.ts'
import { flightProviders, registry, searchFlights } from './registry.ts'
import { aiDaily, limiter, publicSite, visitor } from './site.ts'

const AgentBody = z.object({ message: z.string().min(1).max(2000), history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) })).max(20), trip: Trip.nullable(), saved: z.array(Trip).max(12), view: z.string().max(20), language: z.enum(['en', 'es']) })
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

export function createApp(options: { model?: () => LanguageModel | null } = {}) {
  const app = new Hono()
  const getModel = options.model ?? (() => model())
  const site = publicSite(), minute = limiter(120, 60_000), mine = limiter(20, 86_400_000), everyone = limiter(aiDaily(), 86_400_000)

  app.use('/api/*', async (c, next) => {
    // Refuse other hosts (DNS rebinding) and other origins (another website calling in). Without a public address, only this computer is let in
    const host = c.req.header('host') ?? '', origin = c.req.header('origin')
    if (site ? host !== site.host || (origin && origin !== site.origin) : !LOCAL.test(host) || (origin && !LOCAL.test(origin.replace(/^https?:\/\//, '')))) return c.json({ error: 'forbidden' }, 403)
    if (c.req.method === 'POST') {
      if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ error: 'json-only' }, 415)
    }
    if ((site || c.req.method === 'POST') && !minute(site ? visitor(c) : 'local')) return c.json({ error: 'rate-limit', message: 'Too many requests. Wait a minute and try again.' }, 429)
    await next()
    c.header('cache-control', 'no-store'); c.header('x-content-type-options', 'nosniff')
  })
  app.use('/api/*', bodyLimit({ maxSize: 4_000_000, onError: (c) => c.json({ error: 'too-large' }, 413) }))

  const body = async <S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> => schema.parse(await c.req.json())
  app.onError((e, c) => {
    if (e instanceof ProviderError) return c.json({ error: e.kind, provider: e.provider, message: e.message }, 502)
    if (e instanceof z.ZodError || e instanceof SyntaxError) return c.json({ error: 'invalid', message: e instanceof z.ZodError ? z.prettifyError(e).slice(0, 400) : 'Malformed JSON' }, 400)
    console.error(e)
    return c.json({ error: 'unexpected' }, 500)
  })

  // The keys, the log and the settings are the owner's business, so a public site does not list them
  app.get('/api/status', (c) => { const ai = aiStatus(), version = '0.2.0'; return c.json(site ? { version, public: true, ai: { ...ai, detail: '' }, providers: [], requests: [], cache: { entries: 0, pending: 0 } } : { version, public: false, ai, providers: registry(), requests: recent(), cache: cacheStats() }) })
  app.get('/api/rates', async (c) => c.json(await rates()))
  app.get('/api/weather', async (c) => { const q = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) }).parse(c.req.query()); return c.json(await forecast(q.lat, q.lon)) })
  app.get('/api/places', async (c) => { const q = z.object({ q: z.string().trim().min(2).max(60), language: z.enum(['en', 'es']) }).parse(c.req.query()); return c.json({ places: await findPlaces(q.q, q.language) }) })
  app.get('/api/guide', async (c) => { const place = findCity(z.string().max(160).parse(c.req.query('city'))); return place ? c.json(await nearbyGuide(place)) : c.json({ error: 'invalid', message: 'Unknown city' }, 400) })
  app.get('/api/tours', async (c) => {
    const q = z.object({ city: z.string().max(160), currency: z.string().regex(/^[A-Z]{3}$/), language: z.enum(['en', 'es']) }).parse(c.req.query()), place = findCity(q.city), key = process.env.VIATOR_API_KEY
    if (!place) return c.json({ error: 'invalid', message: 'Unknown city' }, 400)
    return c.json({ connected: !!key, tours: key ? await tours({ ...q, place: `${place.name}, ${countryName(place.cc)}` }, key) : [] })
  })
  app.get('/api/stays', async (c) => {
    const q = z.object({ city: z.string().max(160), from: z.iso.date(), nights: z.coerce.number().int().min(1).max(120), guests: z.coerce.number().int().min(1).max(12), market: z.string().regex(/^[A-Z]{2}$/), language: z.enum(['en', 'es']) }).parse(c.req.query()), place = findCity(q.city), connected = realPrices()
    if (!place) return c.json({ error: 'invalid', message: 'Unknown city' }, 400)
    return c.json({ connected, stays: connected ? await trivago({ ...q, city: place }) : [] })
  })
  app.get('/api/events', async (c) => {
    const day = z.iso.date(), q = z.object({ city: z.string().max(160), from: day, to: day }).parse(c.req.query()), place = findCity(q.city), key = process.env.TICKETMASTER_API_KEY
    if (!place) return c.json({ error: 'invalid', message: 'Unknown city' }, 400)
    return c.json({ connected: !!key, events: key ? await events({ ...q, lat: place.lat, lon: place.lon }, key) : [] })
  })
  app.post('/api/transit', async (c) => c.json(await departures(await body(c, TransitQuery))))
  app.post('/api/along', async (c) => c.json(await along(await body(c, AlongQuery))))
  app.post('/api/flights', async (c) => c.json(await searchFlights(await body(c, FlightSearch), undefined, c.req.raw.signal)))
  app.post('/api/flights/refresh', async (c) => {
    const { offer, search } = await body(c, z.object({ offer: FlightOffer, search: FlightSearch }))
    const p = flightProviders().find((x) => offer.source.provider.startsWith(x.name))
    return c.json({ offer: p ? await p.refreshOffer(offer, search, c.req.raw.signal) : null })
  })
  app.post('/api/route', async (c) => c.json(await route(await body(c, RouteQuery))))
  app.post('/api/matrix', async (c) => c.json(await matrix(await body(c, MatrixQuery))))
  app.post('/api/isochrone', async (c) => c.json(await isochrone(await body(c, IsochroneQuery))))
  // On a public site the owner pays for every question, so one cannot be as long as a whole library of trips
  if (site) app.use('/api/agent', bodyLimit({ maxSize: 250_000, onError: (c) => c.json({ error: 'too-large' }, 413) }))
  app.post('/api/agent', async (c) => {
    const local = options.model ? null : localAI(), m = local ? null : getModel()
    if (!m && !local) return c.json({ error: 'not-configured' }, 503)
    const input = await body(c, AgentBody)
    if (site && !(mine(visitor(c)) && everyone('site'))) return c.json({ error: 'ai-limit' }, 429)
    const fx = await rates().catch(() => bundledRates)
    c.header('content-type', 'application/x-ndjson')
    return streamHttp(c, async (out) => {
      const abort = new AbortController()
      out.onAbort(() => abort.abort())
      const emit = (e: unknown) => void out.write(JSON.stringify(e) + '\n')
      const request = { ...input, rates: fx }, search = async (t: Trip) => (await searchFlights(flightSearchFor(t)!, undefined, abort.signal)).offers
      try { await (local ? runLocal(local, request, emit, search, abort.signal) : runAgent(m!, request, emit, search, abort.signal)) } catch (e) {
        console.error('agent failed:', (e as Error).message)
        const status = ((e as any).lastError ?? e)?.statusCode
        emit({ type: 'error', message: status === 503 ? 'That AI is full right now. Your trip was not changed. Try again in a minute, or pick another one.' : e instanceof LimitError || status === 429 ? 'Your AI plan reached its usage limit. Your trip was not changed.' : 'The AI model did not answer. Your trip was not changed.' })
      }
    })
  })
  // Choosing the AI writes .env, so it exists only on the owner's own computer
  if (!site) {
    app.get('/api/ai', async (c) => { const [claude, chatgpt] = await Promise.all([localState('claude-code'), localState('codex')]); return c.json({ 'claude-code': claude, codex: chatgpt }) })
    app.post('/api/ai', async (c) => {
      const problem = await connect(await body(c, z.union([z.strictObject({ use: z.enum(['claude-code', 'codex', 'none']) }), z.strictObject({ key: z.string().trim().max(400) })])))
      return problem ? c.json({ error: 'refused', message: problem }, 422) : c.json(aiStatus())
    })
    app.post('/api/mcp/:key', async (c) => { const r = await mcp(c.req.param('key'), await c.req.json()); return r ? c.json(r) : c.body(null, 202) })
    app.on(['GET', 'DELETE'], '/api/mcp/:key', (c) => c.body(null, 405))
  }
  app.all('/api/*', (c) => c.json({ error: 'not-found' }, 404))
  return app
}
