# ATLAS

**The world is your itinerary.** A local-first travel planner whose interface is a real 3D globe.

![Japan plan on the globe](docs/screenshots/plan.jpg)

Say "from Bogotá to Japan for 15 days with $3,500: Tokyo, Kyoto and Osaka, incredible food" and ATLAS draws the route, recommends how to move between places, fills every day around real opening hours, adds up the budget and offers better versions of the same trip. Or browse it like a market: pick cities or a ready route, open each one, and add what you like. Everything stays editable, and nothing leaves your computer except the requests listed below.

It works with **no account and no API key**. Without a connected provider ATLAS is an itinerary planner: flights and stays are plain estimates for the budget, never offers, with links to real prices for your dates and a field to save the price you found.

## Run it

Needs Node 22.18 or newer (developed on Node 26) and a browser with WebGL 2.

```sh
npm install
npm start        # production build: http://127.0.0.1:3000, API on http://127.0.0.1:8000
npm run dev      # the same with hot reload
```

If a port is taken the next free one is used and printed. To add keys, `cp .env.example .env`, fill in what you have, restart. **Settings and connections** in the app shows what is really connected.

## What it does

- **Explore**: 126 cities and 12 ready routes across countries, priced from your city, dates, budget and tastes. Build a route city by city and see how to travel each leg.
- **City pages**: what to do, tour operators, food, stays, live weather and how to get there. Recommendations come from Wikivoyage travellers, with links to Google Maps, Viator, GetYourGuide, Tripadvisor, Booking.com and others for the same city and dates.
- **Between places**: train, bus, ferry, car or plane compared, with real departures where operators publish open timetables.
- **Your currency**: chosen from your country the first time, changed in one click.
- **Plan**: route, flights, stays, days, road and preparation, all editing one trip, with conflicts found in each city's own time zone and a suggested fix.
- **Where should I stay?**: the area closest to your own plans. With a hotel provider connected, it ranks real places by the stay plus the transport your itinerary would need from there.
- **Compare**: an exact optimizer returns the cheapest, fastest, least tiring and best balanced versions, and tables up to five scenarios. The original is never overwritten.
- **Budget**: whole minor units, original currencies kept, unknown costs listed (activities included) instead of counted as zero.
- **Preview my trip**: a camera flight through the itinerary, with pause, speed, image and video capture.
- **Travel**: today, next activity, directions, current weather, your booking files, works offline.
- **Road trips**: real roads, elevation, fuel or charging, daily driving limit, viewpoints and chargers along the way.
- **AI agent** (optional): press **Connect an AI** and pick Claude or ChatGPT (your own plan, through Claude Code or Codex already signed in on this computer) or paste a Gemini, Claude or OpenAI key. It edits a draft through 40 validated tools. You approve before anything changes.
- **Share by link**: the plan travels inside the link, without names, notes or expenses. Whoever opens it decides whether to keep it.
- English and Spanish. Undo, versions, JSON, ICS, CSV, GeoJSON and print.

## Where data goes

Trips and attached files live in this browser. The browser asks NASA GIBS, EOX, OpenFreeMap and the AWS terrain tiles for map tiles, and Wikimedia for photos (and Tripadvisor's image server, only with a Viator key). The local API sends coordinates to Valhalla (routes), Open-Meteo (weather), Transitous (timetables) and Overpass (places along a road), nothing to Frankfurter but a request for rates, route, dates and number of travellers to Kiwi.com and trivago if you turn on `ATLAS_REAL_PRICES`, search terms to Duffel, Viator or Ticketmaster if you add their keys, and your trip and message to an AI provider if you configure one.

To let other people open your copy, read [A copy for other people](SECURITY.md#a-copy-for-other-people) first.

## Screens

| | |
| --- | --- |
| ![Exploring destinations](docs/screenshots/explore.jpg) | ![A city page](docs/screenshots/city.jpg) |
| ![A route between countries](docs/screenshots/route.jpg) | ![Budget](docs/screenshots/budget.jpg) |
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
