# ATLAS

**The world is your itinerary.** Say where from, how long and how much. ATLAS shows what fits, what each choice costs in money and hours, and what it does not know.

**Try it: [findatlas.world](https://findatlas.world)**. Free beta, no account.

![Japan plan on the globe](docs/screenshots/plan.jpg)

Most tools show one flight or one hotel at a time. ATLAS adds up the whole trip, compares versions of it, and tells you how sure each number is. The plan stays in your browser and works offline.

## What you can do

- **Explore**: 126 cities and 12 ready routes with a cost from your city, dates and budget. Any other city can be found by name.
- **Plan**: route, days, flights, stays, budget and comparison of one trip. Clashes are found in local time, with a suggested fix.
- **Compare**: an [exact search](docs/OPTIMIZATION_ENGINE.md) gives the cheapest, fastest, least tiring, longest at the destination and best balanced versions, with the reasons.
- **What if**: one more traveller, two more days, by train, without a city. It is a proposal until you accept it.
- **Where should I stay?**: the area within a 20 minute walk of your own plans.
- **Travel**: what is next, how to get there, your booking files and expenses, offline. If a flight is late, see what moves and approve it.
- **Preview**: fly over your trip, and save an image or a video.
- Share by link, or export as JSON, calendar, CSV, GeoJSON or print. English and Spanish. Your currency.

| | |
| --- | --- |
| ![Exploring destinations](docs/screenshots/explore.jpg) | ![A city page](docs/screenshots/city.jpg) |
| ![A route between countries](docs/screenshots/route.jpg) | ![Days with a real walking route](docs/screenshots/day.jpg) |
| ![Comparing versions of a trip](docs/screenshots/compare.jpg) | ![What if, as a proposal](docs/screenshots/whatif.jpg) |
| ![Where should I stay](docs/screenshots/stays.jpg) | ![Budget](docs/screenshots/budget.jpg) |

![Plan, days and travel on a phone](docs/screenshots/phone.jpg)

Real screenshots of this version, 29 December 2026. The phone ones come from an emulated screen.

## What is real and what is estimated

| Real | Estimated by ATLAS, and marked | Never shown |
| --- | --- | --- |
| Roads and walking routes, weather, exchange rates, published timetables, attractions, opening hours where known | Flights, hotels, food, local transport, fares between cities | Invented hotels, availability, reviews or safety scores |

**ATLAS does not sell anything.** It links to the sites that do, and you can save the price you found. That price expires if you change dates or people. Costs nobody knows are listed, not counted as zero.

## Run it on your computer

Needs Node 22.18 or newer and a browser. Without WebGL 2 everything works except the globe.

```sh
npm install
npm start        # http://127.0.0.1:3000, API on http://127.0.0.1:8000
npm run dev      # the same with hot reload
```

**No key is needed.** To add one, `cp .env.example .env`, fill in what you have and restart. **Settings and connections** in the app shows what is really connected.

| | Public site | Your computer |
| --- | --- | --- |
| Everything above | Yes | Yes |
| Real flight and hotel prices | No, permission is missing | `ATLAS_REAL_PRICES=on`, personal use only |
| Duffel flights | No | Tested with its test system only |
| Tours (Viator) and events (Ticketmaster) | No | With your key. **Experimental: never tried with a real one** |
| AI | Your Gemini or Claude key, only in your tab. **Experimental** | Your Claude or ChatGPT plan, a key, or a local model |

Each provider, its terms and how to add one: [Provider matrix](docs/PROVIDER_MATRIX.md).

## Where data goes

Trips and files live in your browser. The browser asks NASA, EOX, OpenFreeMap and AWS for map tiles, and Wikimedia for photos. The local API sends coordinates to Valhalla, Open-Meteo, Transitous and Overpass, and the names of cities you search to Open-Meteo and Wikivoyage. It sends route, dates and number of travellers to a price provider only if you turn it on, and your trip and message to an AI only if you connect one. There is no analytics.

To let other people open your copy, read [A copy for other people](SECURITY.md#a-copy-for-other-people) first.

## How it is built

TypeScript, React, MapLibre and Hono. A pure trip model (`src/domain`), a small API (`src/server`) that runs on Node and on Cloudflare Workers, and the interface (`src/web`). Buttons, typed requests and the AI change a trip through the same validated commands.

| To know | Read |
| --- | --- |
| How it works | [Architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md), [optimizer](docs/OPTIMIZATION_ENGINE.md), [AI](docs/AI_ARCHITECTURE.md), [design](docs/DESIGN_SYSTEM.md) |
| What to trust | [Known limitations](docs/KNOWN_LIMITATIONS.md), [tests](docs/TEST_RESULTS.md), [performance](docs/PERFORMANCE_REPORT.md), [security review](docs/SECURITY_REVIEW.md) |
| Where it is going | [Strategy](docs/PRODUCT_STRATEGY.md), [audit](docs/PRODUCT_AUDIT.md), [competition](docs/COMPETITIVE_ANALYSIS.md), [metrics](docs/PRODUCT_METRICS.md), [progress](docs/IMPLEMENTATION_PROGRESS.md) |
| Running a copy | [Deployment](docs/DEPLOYMENT.md), [security](SECURITY.md) |

Contributions are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code is [MIT](LICENSE). Map tiles, datasets, photos and commercial travel data keep their own terms, listed in [docs/DATA.md](docs/DATA.md).
