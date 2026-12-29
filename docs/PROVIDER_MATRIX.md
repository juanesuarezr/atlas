# Provider matrix

Checked on 27 and 29 December 2026. The same list, with live state, is in the app under Settings and connections. A provider shows as connected only after it has answered in the current session.

**Four kinds of evidence, never mixed:** *real* (the service answered through ATLAS), *sandbox* (the provider's test system), *simulated* (answers written by us, which prove nothing about the provider) and *none*.

| Provider | For | Evidence | Public site | Booking | If it fails |
| --- | --- | --- | --- | --- | --- |
| Valhalla | Roads, walking, areas | Real | On | No | Dashed line and estimated time, labelled |
| Open-Meteo | Weather, city search | Real | On | No | Climate averages. The 126 cities still work |
| Frankfurter | Exchange rates | Real | On | No | Bundled rates with their date |
| Transitous | Timetables | Real | On | No | Estimated time and fare, labelled |
| Overpass | Places along a road | Real | On, often busy | No | Says it did not answer |
| Wikivoyage | City guides | Real | On | No | Attractions from Wikidata |
| Kiwi.com | Flights | Real | **Off, no permission** | On its site | Estimate and search links |
| trivago | Hotels | Real | **Off, no permission** | On its site | Estimate and search links |
| Duffel | Flights | Sandbox | Off | Not built | Estimate and search links |
| Viator, Ticketmaster | Tours, events | Simulated | Off | On their site | Search links |
| Others below | | None | Off | | Search links |

A provider that fails is named on screen with the reason. Its place is never filled with an estimate that looks like an offer.

## Working now, no key

| Provider | Used for | Verified | Terms |
| --- | --- | --- | --- |
| [Valhalla, FOSSGIS server](https://valhalla.openstreetmap.de) | Walking and road routes, travel-time matrix, walking areas, elevation | Real answers in the app | Fair use, OpenStreetMap ODbL |
| [Open-Meteo](https://open-meteo.com/en/docs) | 14-day forecast, 2023 to 2025 climate averages, and [cities by name](https://open-meteo.com/en/docs/geocoding-api) from GeoNames | Real answers in the app | CC BY 4.0, non-commercial, 10,000 calls a day |
| [Frankfurter](https://frankfurter.dev) | Reference exchange rates | Real answers in the app | Fair use. Not the rate a card issuer charges |
| [Transitous](https://transitous.org/sources/) | Train, bus and ferry departures between cities and inside them | Real answers in the app | Non-commercial, credit required. Asks for a contact: set `ATLAS_CONTACT` |
| [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) | Viewpoints, parks and chargers along a road | Real answers on your own computer. The public site uses [Private.coffee](https://overpass.private.coffee/), because the main server asks websites not to use it, and that one is often too busy | Fair use, OpenStreetMap ODbL |
| [Wikivoyage](https://en.wikivoyage.org) | Activities, operators, food and stays in each city page | Bundled for the 126 cities, asked for live in the others | CC BY-SA 4.0 |
| ATLAS estimates | Flight and stay costs for the budget | Always on, replaced by real offers when there are any | Never an offer |

## Real prices, off until you turn them on

Set `ATLAS_REAL_PRICES=on` in `.env`. No account or key. Both are the companies' own public servers for AI tools, not scraping.

| Provider | What it gives | State |
| --- | --- | --- |
| [Kiwi.com](https://www.kiwi.com/en/pages/mcp/) (flights) | Up to 30 offers per direction with flight numbers, times, bags and a link to buy | Tested for real on 27 December 2026: one-way, return and open-jaw trips from Bogotá to Madrid, Rome, Tokyo, Mexico City, Cartagena and Lima |
| [trivago](https://mcp.trivago.com/docs) (stays) | About 25 hotels per search with the cheapest deal, stars, guest rating and a link | Tested for real on 27 December 2026: Madrid, Tokyo, Cartagena |

**Before a copy goes online, ask both for permission.** [Kiwi.com's terms](https://www.kiwi.com/en/pages/content/terms) exclude commercial use and placing its content in another website without written authorisation, and [trivago's](https://www.trivago.com/en-US/st/terms-of-service) allow personal, non-commercial use. Neither publishes limits for these servers.

Kiwi.com does not say which connections are protected, so ATLAS marks every change of airline as a self-transfer.

## Ready, needs your key

| Provider | Variable | State |
| --- | --- | --- |
| [Duffel](https://duffel.com/docs/api/v2/offer-requests/create-offer-request) (flights) | `DUFFEL_ACCESS_TOKEN` | Tested with a real **test token** on 27 December 2026: one-way, return, three-city and family searches, and refreshing an offer. 221 offers of one search were read without dropping any, and every duration matched Duffel's, which confirms that `departing_at` is local airport time. A test token returns invented fares, shown as "Duffel sandbox" and Demo. **Not tested with a live token.** |
| [Viator](https://docs.viator.com/partner-api/technical/) (tours with ratings) | `VIATOR_API_KEY` | Written from the documentation, tested with simulated answers. **Not tested against Viator.** Free affiliate key. |
| [Ticketmaster Discovery](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/) (events) | `TICKETMASTER_API_KEY` | Written from the documentation, tested with simulated answers. **Not tested against Ticketmaster.** Free key, 5,000 calls a day. |
| Claude and ChatGPT plans (agent) | `ATLAS_AI_PROVIDER=claude-code` or `codex` | Tested for real on 27 December 2026 with Claude Code 2.1.358 (Pro plan) and Codex 0.180.0. This computer only |
| Google key (agent) | `GOOGLE_GENERATIVE_AI_API_KEY` | Tested for real on 27 December 2026 with a free key: `gemini-3.6-flash`, then `gemini-3.5-flash-lite` when it is full or silent. Newer free models hung or answered 503 that day |
| Anthropic and OpenAI keys (agent) | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | Not tested with real keys. Default models: `claude-opus-5-6`, `gpt-6.2-sol` |
| Any OpenAI-style server (agent) | `ATLAS_AI_PROVIDER=compatible`, `ATLAS_AI_BASE_URL`, `ATLAS_AI_MODEL` | Tested with Ollama and `qwen2.5:3b` |

The keys of a visitor on the public site work differently: see [AI](AI_ARCHITECTURE.md).

Default models can be changed with `ATLAS_AI_MODEL`. Keys belong in `.env`, never in code.

## Needs commercial approval, not integrated

| Provider | Requirement |
| --- | --- |
| [Skyscanner Travel API](https://skyscannerpartnersupport.zendesk.com/hc/en-us/articles/10881149122717-What-is-the-acceptance-criteria-for-the-Travel-API) | Partner review, established business with large traffic |
| Amadeus Enterprise | [Self-service closed on 17 July 2026](https://www.phocuswire.com/amadeus-shut-down-self-service-apis-portal-developers). Contract only |
| [Booking.com Demand API](https://developers.booking.com/demand/docs/getting-started/prerequisites) | Managed Affiliate Partner |
| [Expedia Rapid](https://developers.expediagroup.com/docs/products/rapid/setup/getting-started) | Partner approval and site review |
| [Hotelbeds](https://developer.hotelbeds.com/documentation) | Evaluation key with 50 requests a day, then agreement and certification |
| [Duffel Stays](https://duffel.com/docs/guides/getting-started-with-stays) | Separate approval on top of the flights token |
| [GetYourGuide](https://partner.getyourguide.com) | Partner approval |

**Google ratings.** Google's [Maps service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) do not allow its places and ratings beside a map that is not Google's. ATLAS uses another map, so it opens the same search in Google Maps instead of copying the ratings.

Links to Booking.com, GetYourGuide, Tripadvisor and similar sites are plain searches for the city and dates. They are not partnerships and carry no affiliate code.

Toll prices and charger availability are not connected. ATLAS says so where it matters.

## Conditions in one place

"Not checked" means exactly that. Read the current terms before relying on a row.

| Provider | Price | Access | Commercial use | Saving answers | Credit | Affiliate |
| --- | --- | --- | --- | --- | --- | --- |
| Valhalla (FOSSGIS) | Free | None | Fair use. For a business, run your own | ODbL allows it. ATLAS keeps them in memory | OpenStreetMap | No |
| Open-Meteo | Free | None | **No.** It sells a commercial plan | One hour | Open-Meteo, GeoNames | No |
| Frankfurter | Free | None | Not checked | Six hours | Name | No |
| Transitous | Free | Contact address | **No** | Six hours | Its sources page | No |
| Overpass | Free | None | Fair use. For a business, run your own | One day | OpenStreetMap | No |
| Wikivoyage | Free | None | Yes, sharing alike | Bundled | Link to the article | No |
| Kiwi.com | Free | None | **No, unless authorised in writing** | Five minutes | Name | Separate program |
| trivago | Free | None | **No, personal use** | Five minutes | Name | Not checked |
| Duffel | Fee per order | Token, self-service | Yes | Not saved | None | No, you become the seller |
| Viator | Free | Affiliate key | Yes, as an affiliate | One hour | Name | Yes |
| Ticketmaster | Free | Key | Its terms, not checked in full | One hour | Name | Separate program |

**Not covered by any source today:** rental cars, live seats on trains, ferries in cities outside the 126, table reservations, tolls, and verified wheelchair access beyond what OpenStreetMap has.

If ATLAS ever earns money, Open-Meteo and Transitous must be paid for or replaced first.

## Adding a flight provider

1. Write an adapter with the `FlightProvider` interface in `src/domain/providers.ts`: `search` and `refreshOffer`. `src/server/duffel.ts` is the example.
2. Use the request helper in `src/server/net.ts` for timeouts, retries, error kinds and the log.
3. Return times in UTC, prices in minor units, `null` for anything the provider does not say, and `source` with `dataType: 'live'` and the expiry.
4. Add it to `flightProviders()` and `registry()` in `src/server/registry.ts`, and its variable to `.env.example`.
5. Test failure, rate limit, partial data and expiry, as in `tests/unit/providers.test.ts`.
6. Read its caching, attribution and redistribution terms first.

Live stays come through `GET /api/stays` (`trivago()` in `src/server/real.ts`). When it has nothing, the Stays panel shows estimates by comfort level, the area closest to the plan and links to real prices.
