# Known limitations

## Prices and availability

- Without a Duffel token every flight price is synthetic. Every accommodation price is synthetic in all cases.
- Intercity fares and times, daily food and local transport costs are estimates written for ATLAS, not quotes.
- The optimizer chooses among those same demonstration and estimated options. Its answer is exact for them, not for the real market. With live flights, alternatives still use demonstration fares.
- Bag fees, tolls and vignettes are listed as unknown and left out of the total.

## Not implemented

- Live accommodation, bookings and payments.
- Public transport timetables, ferries and cycling routes. Transit times inside a city are approximations.
- Toll prices, charging-station locations, guest reviews, table availability, tickets, events and concerts.
- Visa, passport, health and insurance rules. ATLAS links to official pages. Some of those sites refuse automated checks, so open them before relying on a link.
- Nearby-airport search, airline preference and neighbourhood scores.
- Moving outdoor plans to a drier day automatically. The forecast is shown and you decide.
- File attachments on activities (notes and links work), PDF export (print to PDF works), comments, voting, sync and sharing.
- Weather, ferry, cycling and price-heat map layers.

## Coverage

- 62 cities. Up to 24 attractions and a sample of up to 24 restaurants in each. Cartagena and Cancún have fewer than 10 attractions and Punta Cana has none. Cities outside the list cannot be planned.
- Opening hours come from OpenStreetMap and may be missing or old. Holiday and seasonal hours are treated as unknown.
- Rail lines are drawn on real tracks where the router answered. Elsewhere the leg is dashed and labelled schematic.
- 3D buildings depend on OpenStreetMap and are sparse in some cities.

## Limits by design

- Alternatives keep every activity. When a reordered trip leaves less room, some clash, and the count is shown so you can fix them.
- The route optimizer handles up to 9 destinations. Filling free time is a heuristic.
- The built-in reader understands common English and Spanish requests, not everything. It lists what it assumed. An AI model reads more.
- Small local models can describe a proposal badly. The list of changes above the Apply button is calculated by ATLAS, so trust that one.
- Trips live in one browser. Clearing site data deletes them: export what matters.
- Server messages, provider details, place descriptions and default trip names stay in English when the interface is in Spanish.
- Offline mode opens saved trips and panels. Map tiles, photos and live answers need a connection.
- Video capture saves WebM in browsers that support recording a canvas.
- Checked only in Chromium on one Apple silicon Mac. Safari, Firefox and real phones were not tested. Small screens were tested by emulation.
