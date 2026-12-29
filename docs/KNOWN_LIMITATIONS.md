# Known limitations

## Prices and availability

- With `ATLAS_REAL_PRICES` off and no Duffel token, every flight and accommodation price is an estimate. ATLAS then recommends no airline or hotel: it links to real prices and keeps the one you type.
- A new trip always starts with an estimated flight and stays. The hours of that flight are also estimates, and they decide how much of the first and last day is free. Changing dates, travellers or cities estimates the flight again. A flight you typed or locked stays, with a warning that its price was for other dates.
- A real price remembers the dates, nights and people it was asked for. When they change it is marked as expired and leaves the "real" part of the budget, but it stays in the total until you check it again. ATLAS does not refresh it alone.
- Hotels are priced as rooms for one or two people. A family may pay less in one larger room.
- The AI agent sees real flights but only estimated stays.
- Intercity fares and times, daily food and local transport costs are estimates written for ATLAS, not quotes.
- The optimizer chooses among those same estimates. Its answer is exact for them, not for the real market: use it to compare routes and pace, not to decide what to buy.
- Bag fees, tolls and vignettes are listed as unknown and left out of the total.

## Not implemented

- Bookings and payments. Flights, stays and tours open on the site that sells them.
- Ratings from Google, for licence reasons (see [provider status](PROVIDER_MATRIX.md)). Ratings and prices of tours need a Viator key, events need a Ticketmaster key.
- Toll prices, charger availability, table availability and neighbourhood scores.
- Visa, passport, health and insurance rules. ATLAS links to official pages. Some of those sites refuse automated checks, so open them before relying on a link.
- Filters by wifi or neighbourhood in stays: no connected source provides them.
- Comments, voting, accounts and sync. They need a server that stores trips. To continue on another device, use a link or a file: it is a copy, and later changes do not travel.
- Short or revocable links. A shared trip is a copy inside a link of about 2,000 to 4,500 characters: later changes need a new link, and some apps may cut a long one.

## Timetables

- Real departures appear only where operators publish open data. Coverage is strong in Europe, Japan and North America and thin elsewhere. Without it, times and fares are ATLAS estimates and say so.
- Operators rarely publish months ahead. For a later date ATLAS shows the same weekday of the nearest published week and says so.
- Timetables carry no prices and no seats.

## Coverage

- 126 cities. Up to 24 attractions and a sample of up to 24 restaurants in each. Beach and nature destinations have fewer: San Andrés and Punta Cana have no attractions in Wikidata, so only traveller recommendations appear.
- **Any other city can be found by name**, with less in it: no automatic plans for each day, no climate averages, daily costs borrowed from the closest known city of the same country, or of all, and no ferries. Recommendations appear only if Wikivoyage has an article. Between cities more than 900 km apart no road is looked for.
- City recommendations are written by Wikivoyage volunteers, in English. Some are years old: the date of the last check is shown when there is one, prices are theirs, and closed places may remain.
- Opening hours come from OpenStreetMap and may be missing or old. Holiday and seasonal hours are treated as unknown.
- Rail lines are drawn on real tracks where the router answered. Elsewhere the leg is dashed and labelled schematic.
- 3D buildings depend on OpenStreetMap and are sparse in some cities.

## Limits by design

- Alternatives keep every activity. When a reordered trip leaves less room, some clash, and the count is shown so you can fix them.
- The route optimizer handles up to 9 destinations. Filling free time is a heuristic.
- Using a Claude or ChatGPT plan works only on the computer where Claude Code or Codex is signed in. On the public site each visitor can use their own Gemini or Claude key, in that tab only. ChatGPT keys cannot work there. This was not tried with a working key.
- The built-in reader understands common English and Spanish requests, not everything. It lists what it assumed, what it left out and the words it did not use. An AI model reads more.
- Small local models can describe a proposal badly. The list of changes above the Apply button is calculated by ATLAS, so trust that one.
- Several tabs share the same trips. When two of them change the same trip, the last change stays and the other is kept in its versions.
- Trips and attached files live in one browser. Clearing site data deletes them: export what matters. Exports do not include the files.
- Provider details, place descriptions and some server messages stay in English when the interface is in Spanish.
- Offline mode opens saved trips and panels. Map tiles, photos and live answers need a connection.
- Video capture saves WebM in browsers that support recording a canvas.
- Checked in Chromium and Firefox, and the phone layout also in WebKit, on one Apple silicon Mac. The Safari app, real phones and screen readers were not tested. Small screens were tested by emulation.
- Delays and closures are the ones you report. No source of live flight status is connected.
- The pages for search engines cover the 12 ready routes, with costs calculated the day the site was built.
- Nobody outside the project has tried ATLAS in a session. See the [protocol](PRODUCT_METRICS.md#usability-protocol).
