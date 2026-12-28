import type { FlightOffer } from '../domain/types.ts'
import { dedupe, demoFlightProvider, type FlightProvider, type FlightSearch, type ProviderStatus } from '../domain/providers.ts'
import { duffel } from './duffel.ts'
import { kiwi, realPrices } from './real.ts'
import { cities } from '../domain/world.ts'
import { ProviderError, recent, type FailureKind } from './net.ts'
import { aiStatus } from './model.ts'

export type ProviderInfo = { id: string; name: string; kind: string; status: ProviderStatus; detail: string; coverage: string; auth: string; limits: string; freshness: string; attribution: string; caching: string; docs: string; env?: string; lastError?: string }

export function flightProviders(env = process.env): FlightProvider[] {
  return [...(realPrices(env) ? [kiwi()] : []), ...(env.DUFFEL_ACCESS_TOKEN ? [duffel(env.DUFFEL_ACCESS_TOKEN)] : []), demoFlightProvider]
}

export type ProviderReport = { provider: string; ok: boolean; offers: number; ms: number; error?: FailureKind }
/** Asks every configured provider in parallel. A failing or slow one never hides the others, and is always reported. */
export async function searchFlights(q: FlightSearch, providers = flightProviders(), signal?: AbortSignal, budgetMs = 24_000): Promise<{ offers: FlightOffer[]; reports: ProviderReport[] }> {
  const results = await Promise.all(providers.map(async (p) => {
    const t0 = performance.now(), ms = () => Math.round(performance.now() - t0)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const slow = new Promise<never>((_, no) => { timer = setTimeout(() => no(new ProviderError(p.name, 'timeout', 'The provider took too long')), budgetMs) })
      const offers = await Promise.race([p.search(q, signal), slow])
      return { offers, report: { provider: p.name, ok: true, offers: offers.length, ms: ms() } as ProviderReport }
    } catch (e) {
      return { offers: [], report: { provider: p.name, ok: false, offers: 0, ms: ms(), error: e instanceof ProviderError ? e.kind : ('unavailable' as const) } }
    } finally { clearTimeout(timer) }
  }))
  // Once real offers exist, an invented price beside them could only mislead
  const real = results.some((r) => r.offers.some((o) => o.source.dataType !== 'demo')), kept = results.map((r) => ({ ...r, offers: r.offers.filter((o) => !real || o.source.dataType !== 'demo') }))
  return { offers: dedupe(kept.flatMap((r) => r.offers)), reports: kept.filter((r) => !real || r.offers.length || !r.report.ok).map((r) => r.report) }
}

/** Open services count as connected only after a real successful answer in this session. */
function observed(provider: string): Pick<ProviderInfo, 'status' | 'detail' | 'lastError'> {
  const last = recent().find((e) => e.provider === provider && !e.cached)
  if (!last) return { status: 'not-configured', detail: 'No key needed. Not contacted yet in this session.' }
  return last.ok ? { status: 'connected', detail: `Last answered ${last.at}` } : { status: 'unavailable', detail: `Last attempt failed at ${last.at}`, lastError: last.error }
}

export function registry(env = process.env): ProviderInfo[] {
  const ai = aiStatus(env)
  const duffelSeen = observed('Duffel'), viatorSeen = observed('Viator'), eventsSeen = observed('Ticketmaster')
  const open = (name: string) => ({ ...(realPrices(env) ? observed(name) : { status: 'not-configured' as const, detail: 'Off. Set ATLAS_REAL_PRICES=on in .env to use it. No account needed.' }), auth: 'None', limits: 'Personal, non-commercial use. Ask before going online', freshness: 'Live', caching: 'Five minutes', env: 'ATLAS_REAL_PRICES' })
  return [
    { id: 'demo', name: 'ATLAS Demo', kind: 'Flights and stays', status: 'demo', detail: 'Synthetic, repeatable offers. Never real inventory.', coverage: `${cities.length} cities`, auth: 'None', limits: 'None', freshness: 'Generated on request', attribution: 'None', caching: 'Allowed', docs: 'docs/PROVIDER_STATUS.md' },
    { id: 'kiwi', name: 'Kiwi.com', kind: 'Flights', ...open('Kiwi.com'), coverage: 'Worldwide, low-cost airlines included', attribution: 'Kiwi.com', docs: 'https://www.kiwi.com/en/pages/mcp/' },
    { id: 'trivago', name: 'trivago', kind: 'Stays', ...open('trivago'), coverage: 'Worldwide, compares booking sites', attribution: 'trivago', docs: 'https://mcp.trivago.com/docs' },
    { id: 'duffel', name: 'Duffel', kind: 'Flights', ...(env.DUFFEL_ACCESS_TOKEN ? { ...duffelSeen, detail: duffelSeen.status === 'not-configured' ? 'Token present. Not contacted yet in this session.' : duffelSeen.detail } : { status: 'not-configured' as const, detail: 'Adapter ready. Add a token to search.' }), coverage: 'Airlines Duffel sells', auth: 'Access token, self-service', limits: '60 requests per minute', freshness: 'Offers expire within about 30 minutes', attribution: 'None', caching: 'Not cached here', docs: 'https://duffel.com/docs/api', env: 'DUFFEL_ACCESS_TOKEN' },
    { id: 'viator', name: 'Viator', kind: 'Tours and activities with ratings', ...(env.VIATOR_API_KEY ? { ...viatorSeen, detail: viatorSeen.status === 'not-configured' ? 'Key present. Not contacted yet in this session.' : viatorSeen.detail } : { status: 'not-configured' as const, detail: 'Adapter ready. Add a free affiliate key to see rated tours in every city.' }), coverage: 'Worldwide', auth: 'Affiliate key, free and immediate', limits: 'Set by Viator', freshness: 'Hourly', attribution: 'Viator', caching: 'One hour', docs: 'https://partnerresources.viator.com/travel-commerce/affiliate/', env: 'VIATOR_API_KEY' },
    { id: 'ticketmaster', name: 'Ticketmaster', kind: 'Events', ...(env.TICKETMASTER_API_KEY ? { ...eventsSeen, detail: eventsSeen.status === 'not-configured' ? 'Key present. Not contacted yet in this session.' : eventsSeen.detail } : { status: 'not-configured' as const, detail: 'Adapter ready. Add a free key to see concerts, sport and theatre on your dates.' }), coverage: 'North America, Europe, Mexico, Australia, New Zealand and more', auth: 'API key, free and self-service', limits: '5,000 calls a day, 5 per second', freshness: 'Hourly', attribution: 'Ticketmaster', caching: 'One hour', docs: 'https://developer.ticketmaster.com', env: 'TICKETMASTER_API_KEY' },
    { id: 'transitous', name: 'Transitous', kind: 'Train, bus and ferry timetables', ...observed('Transitous'), coverage: 'Where operators publish open timetables: strong in Europe, Japan and North America, thin elsewhere', auth: 'None', limits: 'Non-commercial, fair use', freshness: 'Daily, with some live delays', attribution: 'transitous.org/sources', caching: 'Six hours', docs: 'https://transitous.org' },
    { id: 'overpass', name: 'Overpass (OpenStreetMap)', kind: 'Viewpoints, parks and chargers on the road', ...observed('Overpass'), coverage: 'Worldwide where mapped', auth: 'None', limits: 'Fair use', freshness: 'Minutes', attribution: '© OpenStreetMap contributors', caching: 'One day', docs: 'https://wiki.openstreetmap.org/wiki/Overpass_API' },
    { id: 'wikivoyage', name: 'Wikivoyage', kind: 'Activities, tour operators, food and stays', status: 'connected', detail: 'Bundled with ATLAS as one file per city.', coverage: `${cities.length} cities`, auth: 'None', limits: 'None', freshness: 'Rebuilt with scripts/build-guide.ts', attribution: 'CC BY-SA 4.0, trimmed', caching: 'Bundled', docs: 'https://en.wikivoyage.org' },
    { id: 'valhalla', name: 'Valhalla (FOSSGIS)', kind: 'Walking, cycling and road routes', ...observed('Valhalla'), coverage: 'Worldwide where OpenStreetMap has roads. No public transport.', auth: 'None', limits: 'Fair use', freshness: 'OpenStreetMap extracts', attribution: '© OpenStreetMap contributors', caching: 'Allowed (ODbL)', docs: 'https://valhalla.openstreetmap.de' },
    { id: 'open-meteo', name: 'Open-Meteo', kind: 'Weather', ...observed('Open-Meteo'), coverage: 'Worldwide, 14 days ahead', auth: 'None', limits: '10,000 calls a day, non-commercial', freshness: 'Hourly', attribution: 'CC BY 4.0', caching: 'One hour', docs: 'https://open-meteo.com/en/docs' },
    { id: 'frankfurter', name: 'Frankfurter', kind: 'Exchange rates', ...observed('Frankfurter'), coverage: 'Central bank reference rates', auth: 'None', limits: 'Fair use', freshness: 'Daily', attribution: 'Frankfurter', caching: 'Six hours', docs: 'https://frankfurter.dev' },
    { id: 'ai', name: ai.name, kind: 'AI agent', status: ai.ready ? 'connected' : 'not-configured', detail: ai.detail, coverage: 'Trip editing through validated tools', auth: 'Claude Code or Codex signed in on this computer, an API key, or a local OpenAI-compatible server', limits: 'Set by the model provider', freshness: 'On request', attribution: 'None', caching: 'None', docs: 'docs/PROVIDER_STATUS.md', env: 'ATLAS_AI_PROVIDER, ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY, ATLAS_AI_BASE_URL' },
    ...([
      ['skyscanner', 'Skyscanner Travel API', 'Flights', 'Partner review. Asks for an established business with over 100k monthly traffic.', 'https://developers.skyscanner.net'],
      ['amadeus', 'Amadeus Enterprise', 'Flights', 'The self-service portal closed on 17 July 2026. Enterprise contract only.', 'https://developers.amadeus.com'],
      ['duffel-stays', 'Duffel Stays', 'Stays', 'Same account as flights, but access is requested separately.', 'https://duffel.com/docs/guides/getting-started-with-stays'],
      ['getyourguide', 'GetYourGuide', 'Tours', 'Partner approval. ATLAS links to its search page meanwhile.', 'https://partner.getyourguide.com'],
      ['google-places', 'Google Places', 'Ratings', 'Its terms do not allow showing ratings beside a non-Google map, so ATLAS links to Google Maps instead.', 'https://cloud.google.com/maps-platform/terms/maps-service-terms'],
      ['booking', 'Booking.com Demand API', 'Stays', 'Managed Affiliate Partners only.', 'https://developers.booking.com/demand'],
      ['expedia', 'Expedia Rapid', 'Stays', 'Partner approval, then a site review before production.', 'https://developers.expediagroup.com/rapid'],
      ['hotelbeds', 'Hotelbeds APItude', 'Stays', 'Free evaluation key with 50 requests a day. Production needs an agreement and certification. No adapter yet.', 'https://developer.hotelbeds.com'],
    ] as const).map(([id, name, kind, detail, docs]): ProviderInfo => ({ id, name, kind, status: 'requires-approval', detail, docs, coverage: 'Not integrated', auth: 'Commercial agreement', limits: 'Set by contract', freshness: 'Not integrated', attribution: 'Set by contract', caching: 'Set by contract' })),
  ]
}
