# Known limitations

## Prices and availability

- With `ATLAS_REAL_PRICES` off and no Duffel token, every flight and accommodation price is synthetic.
- A new trip always starts with a demonstration flight and stays. Pick real ones in Flights and Stays. Changing dates, travellers or cities puts a demonstration flight back, because the real one was for the old dates.
- A real hotel keeps the price it had when it was picked, also after changing dates. Pick it again to update it.
- Hotels are priced as rooms for one or two people. A family may pay less in one larger room.
- The AI agent sees real flights but only demonstration stays.
- Intercity fares and times, daily food and local transport costs are estimates written for ATLAS, not quotes.
- The optimizer chooses among those same demonstration and estimated options. Its answer is exact for them, not for the real market. With live flights, alternatives still use demonstration fares.
- Bag fees, tolls and vignettes are listed as unknown and left out of the total.

## Not implemented

- Bookings and payments. Flights, stays and tours open on the site that sells them.
- Ratings from Google, for licence reasons (see [provider status](PROVIDER_STATUS.md)). Ratings and prices of tours need a Viator key, events need a Ticketmaster key.
- Toll prices, charger availability, table availability and neighbourhood scores.
- Visa, passport, health and insurance rules. ATLAS links to official pages. Some of those sites refuse automated checks, so open them before relying on a link.
- Filters by wifi or neighbourhood in stays: no connected source provides them.
- Comments, voting, accounts and sync. They need a database.
- Short or revocable links. A shared trip is a copy inside a link of about 2,000 to 4,500 characters: later changes need a new link, and some apps may cut a long one.

## Timetables

- Real departures appear only where operators publish open data. Coverage is strong in Europe, Japan and North America and thin elsewhere. Without it, times and fares are ATLAS estimates and say so.
- Operators rarely publish months ahead. For a later date ATLAS shows the same weekday of the nearest published week and says so.
- Timetables carry no prices and no seats.

## Coverage

- 126 cities. Up to 24 attractions and a sample of up to 24 restaurants in each. Beach and nature destinations have fewer: San Andrés and Punta Cana have no attractions in Wikidata, so only traveller recommendations appear. Cities outside the list cannot be planned.
- City recommendations are written by Wikivoyage volunteers, in English. Some are years old: the date of the last check is shown when there is one, prices are theirs, and closed places may remain.
- Opening hours come from OpenStreetMap and may be missing or old. Holiday and seasonal hours are treated as unknown.
- Rail lines are drawn on real tracks where the router answered. Elsewhere the leg is dashed and labelled schematic.
- 3D buildings depend on OpenStreetMap and are sparse in some cities.

## Limits by design

- Alternatives keep every activity. When a reordered trip leaves less room, some clash, and the count is shown so you can fix them.
- The route optimizer handles up to 9 destinations. Filling free time is a heuristic.
- Using a Claude or ChatGPT plan works only on the computer where Claude Code or Codex is signed in. An online copy needs keys.
- The built-in reader understands common English and Spanish requests, not everything. It lists what it assumed. An AI model reads more.
- Small local models can describe a proposal badly. The list of changes above the Apply button is calculated by ATLAS, so trust that one.
- Trips and attached files live in one browser. Clearing site data deletes them: export what matters. Exports do not include the files.
- Provider details, place descriptions and some server messages stay in English when the interface is in Spanish.
- Offline mode opens saved trips and panels. Map tiles, photos and live answers need a connection.
- Video capture saves WebM in browsers that support recording a canvas.
- Checked in Chromium, and the phone layout also in WebKit, on one Apple silicon Mac. The Safari app, Firefox and real phones were not tested. Small screens were tested by emulation.
