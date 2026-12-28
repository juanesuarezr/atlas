# Decisions

| # | Decision | Why | Cost |
| --- | --- | --- | --- |
| 1 | MapLibre GL 6 globe instead of CesiumJS | One renderer from space to a street with vector tiles, 3D buildings and terrain, no token. Cesium's imagery and buildings need an ion account. | No photorealistic 3D tiles |
| 2 | One TypeScript package instead of a monorepo | One domain model shared by browser, API and tests. Twelve packages would have been mostly empty. | Boundaries are kept by review, not by packages |
| 3 | Vite and Hono instead of Next.js | A local app with one page has nothing to render on a server | A hosted version would need its own setup |
| 4 | Exact optimizer in TypeScript instead of OR-Tools in Python | Trips have 9 stops or fewer. The full answer takes well under half a second, in the browser, offline. Tests compare it with brute force. | Beyond 9 stops it declines |
| 5 | Commands as the only way to change a trip | Buttons, text and the agent obey the same rules and locks | A new edit needs a command |
| 6 | Agent works on a draft and proposes | The person decides. A wrong tool call costs nothing. | One extra click |
| 7 | Local storage instead of IndexedDB or SQLite | A trip is tens of kilobytes. Versions are capped at 15 per trip. A full disk shows a warning. | About 5 MB in total |
| 8 | Synthetic offers come from seeded formulas | Same search, same answer. Tests and the demo use the provider interface that live data uses. | Prices are illustrative only |
| 9 | Duffel is the first live flight provider | Self-service access and a test mode. Amadeus closed its self-service portal on 17 July 2026; Skyscanner, Booking.com and Expedia need partner approval. | Live search needs a token |
| 10 | Valhalla, Open-Meteo and Frankfurter for live data | Open, no key, terms allow this use | Fair-use limits, non-commercial for Open-Meteo |
| 11 | Unknown hours use a cautious 09:00 to 18:00 window when planning | Keeps museums out of the evening without claiming they are closed | A night venue without hours needs moving by hand |
| 12 | Balanced prefers plans inside the budget | A better plan you cannot pay for is not better | The unrestricted plans remain in the chart |
| 13 | MIT for the code | Simple and compatible with every runtime dependency | No patent grant, unlike Apache-2.0 |
| 14 | No visa evaluation | It depends on nationality and purpose and changes often. ATLAS links to official pages with the date checked. | The traveller must read them |
