# ATLAS

**The world is your itinerary.** A local-first travel planner whose interface is a real 3D globe.

![Japan plan on the globe](docs/screenshots/plan.jpg)

Say "from Bogotá to Japan for 15 days with $3,500: Tokyo, Kyoto and Osaka, incredible food" and ATLAS draws the route, compares flights and places to stay, fills every day around real opening hours, adds up the budget and offers better versions of the same trip. Everything stays editable, and nothing leaves your computer except the requests listed below.

It works with **no account and no API key**. Without keys, flight and accommodation prices are synthetic and marked **Demo** everywhere.

## Run it

Needs Node 22.18 or newer (developed on Node 26) and a browser with WebGL 2.

```sh
npm install
npm start        # production build: http://127.0.0.1:3000, API on http://127.0.0.1:8000
npm run dev      # the same with hot reload
```

If a port is taken the next free one is used and printed. To add keys, `cp .env.example .env`, fill in what you have, restart. **Settings and connections** in the app shows what is really connected.

## What it does

- **Explore**: 62 cities priced from your city, dates, budget and tastes.
- **Plan**: route, flights, stays, days, road and preparation, all editing one trip, with conflicts found in each city's own time zone and a suggested fix.
- **Where should I stay?**: ranks places by the stay plus the transport your own itinerary would need from there.
- **Compare**: an exact optimizer returns the cheapest, fastest, least tiring and best balanced versions, and tables up to five scenarios. The original is never overwritten.
- **Budget**: whole minor units, original currencies kept, unknown costs listed instead of counted as zero.
- **Preview my trip**: a camera flight through the itinerary, with pause, speed, image and video capture.
- **Travel**: today, next activity, directions, works offline.
- **Road trips**: real roads, elevation, fuel or charging, daily driving limit.
- **AI agent** (optional): edits a draft through 39 validated tools. You approve before anything changes.
- English and Spanish. Undo, versions, JSON, ICS, CSV, GeoJSON and print.

## Where data goes

Trips live in this browser's local storage. The browser asks NASA GIBS, EOX, OpenFreeMap and the AWS terrain tiles for map tiles, and Wikimedia for photos. The local API sends coordinates to Valhalla (routes) and Open-Meteo (weather), nothing to Frankfurter but a request for rates, search terms to Duffel if you add a token, and your trip and message to an AI provider if you configure one.

## Screens

| | |
| --- | --- |
| ![Days with a real walking route](docs/screenshots/day.jpg) | ![Comparing versions of a trip](docs/screenshots/compare.jpg) |
| ![Where should I stay](docs/screenshots/stays.jpg) | ![Preview flight](docs/screenshots/preview.jpg) |

## Documentation

- [Architecture](docs/ARCHITECTURE.md) and [decisions](docs/DECISIONS.md)
- [Providers: status, keys and adding one](docs/PROVIDER_STATUS.md)
- [Data sources and licences](docs/DATA.md)
- [Test results and measurements](docs/TEST_RESULTS.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md) and [progress](docs/PROGRESS.md)
- [Contributing](CONTRIBUTING.md) and [security](SECURITY.md)

## Licence

The source code is [MIT](LICENSE). Map tiles, datasets, photos and any commercial travel data keep their own terms, listed in [docs/DATA.md](docs/DATA.md). The code licence grants no right to redistribute provider data.
