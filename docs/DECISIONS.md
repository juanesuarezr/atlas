# Decisions

| # | Decision | Why | Cost |
| --- | --- | --- | --- |
| 1 | MapLibre GL 6 globe instead of CesiumJS | One renderer from space to a street with vector tiles, 3D buildings and terrain, no token. Cesium's imagery and buildings need an ion account. | No photorealistic 3D tiles |
| 2 | One TypeScript package instead of a monorepo | One domain model shared by browser, API and tests. Twelve packages would have been mostly empty. | Boundaries are kept by review, not by packages |
| 3 | Vite and Hono instead of Next.js | A local app with one page has nothing to render on a server | Search engines saw nothing until decision 28 |
| 4 | Exact optimizer in TypeScript instead of OR-Tools in Python | Trips have 9 stops or fewer. The full answer takes well under half a second, in the browser, offline. Tests compare it with brute force. | Beyond 9 stops it declines |
| 5 | Commands as the only way to change a trip | Buttons, text and the agent obey the same rules and locks | A new edit needs a command |
| 6 | Agent works on a draft and proposes | The person decides. A wrong tool call costs nothing. | One extra click |
| 7 | Local storage instead of IndexedDB or SQLite | A trip is tens of kilobytes. Versions are capped at 15 per trip. A full disk shows a warning. | About 5 MB in total |
| 8 | Estimates come from seeded formulas | Same search, same answer. They use the provider interface that live data uses, without airline or hotel names, and the app never ranks them as offers. | Prices are illustrative only |
| 9 | Duffel is the first live flight provider | Self-service access and a test mode. Amadeus closed its self-service portal on 17 July 2026; Skyscanner, Booking.com and Expedia need partner approval. | Live search needs a token |
| 10 | Valhalla, Open-Meteo and Frankfurter for live data | Open, no key, terms allow this use | Fair-use limits, non-commercial for Open-Meteo |
| 11 | Unknown hours use a cautious 09:00 to 18:00 window when planning | Keeps museums out of the evening without claiming they are closed | A night venue without hours needs moving by hand |
| 12 | Balanced prefers plans inside the budget | A better plan you cannot pay for is not better | The unrestricted plans remain in the chart |
| 13 | MIT for the code | Simple and compatible with every runtime dependency | No patent grant, unlike Apache-2.0 |
| 14 | No visa evaluation | It depends on nationality and purpose and changes often. ATLAS links to official pages with the date checked. | The traveller must read them |
| 15 | City recommendations come from Wikivoyage, with outbound searches to the big platforms | Open licence, worldwide, no key. Google forbids its ratings beside another map; the others need approval. | Text in English, no scores without a Viator key |
| 16 | Transitous for timetables | One open service for many countries. Per-country feeds would be a project of their own. | Non-commercial. A paid product needs another source |
| 17 | The display currency follows the browser's region | Nobody should convert by hand. Original currencies stay in the trip. | A traveller abroad with a foreign browser changes it once |
| 18 | Booking files stay in the browser (IndexedDB) | They hold personal data, so they never reach a server | Not included in exports, lost with the site data |
| 19 | Claude and ChatGPT plans run through the owner's own Claude Code or Codex, over a small MCP endpoint | No key, no bill and no credentials seen by ATLAS. The program gets only the trip tools: no files, terminal or web. Anthropic forbids offering its sign-in or routing visitors' requests through plans, and allows a person to use their own unmodified Claude Code ([rules](https://code.claude.com/docs/en/legal-and-compliance), read 27 December 2026). | This computer only. An online copy needs keys. Shipping it to others needs Anthropic's Commercial Terms |
| 20 | Not using OpenAI's sign-in for local open-source apps yet | [It exists](https://developers.openai.com/siwc/token-sharing-open-source) and is official, but it is a preview and Codex already works with less code | Revisit if Codex becomes a burden |
| 21 | Real prices come from the public AI servers of Kiwi.com and trivago, behind a switch | Official, free, no account, and they cover Colombia. Open-source projects have no fares of their own: they read Google Flights without permission | Personal use only. Permission or another source is needed before going online |
| 22 | A shared trip travels inside its link instead of on a server | No database, no accounts, and nothing of the traveller's to protect or lose | Long links, no revoking, no later updates |
| 23 | One variable, `ATLAS_PUBLIC_URL`, separates the owner's copy from a public one | Everything risky closes together, and a forgotten setting leaves the site closed rather than open | Limits are counted per server, in memory |
| 24 | On a public site the AI has a daily limit and the simple planner takes over | The owner pays for each question. Gemini's free tier also may not serve visitors in Europe ([terms](https://aistudio.google.com/docs/terms), read 28 December 2026) | After the limit, only common requests are understood |
| 25 | The public copy runs on Cloudflare Workers, without AI | Same Hono API, files served free of charge, limits per visitor built in | 10 ms of processor time per request on the free plan, and no AI until there is a shared daily counter |
| 26 | The catalogue of attractions loads after the first screen | It was 391 KB that nobody needs to type a sentence. The page is usable in 2.8 s instead of 7 on a slow phone | Panels wait for it, and code must not read it at start |
| 27 | A visitor's own AI runs in their tab, not through the Worker | ATLAS never holds a stranger's key and pays nothing | Two more hosts in the security policy, and no OpenAI, which does not let pages read its answers |
| 28 | Plain pages written at build time instead of a server that renders | Twelve routes do not justify changing the framework | Costs on those pages are from the day of the build |
| 29 | A found city carries its own data in its id | No database of cities to keep, and links keep working | Long ids, and older versions cannot read those trips |
| 30 | Prices keep the terms they were asked for | Any change of dates, nights or people expires them everywhere at once, with no list of cases to remember | Prices saved before this have no terms and expire only by time |
| 31 | What-if and delays make a proposal | Trying something must never risk the plan | One more press to accept |
| 32 | Zod without generated code (`jitless`) | The security policy forbids it, and Firefox reported each attempt | Checks are slightly slower, not noticeable |
| 33 | Dynamic programming stays, no constraint solver | Same answer in under half a second up to 9 cities, with no extra megabytes | A new kind of rule needs code |
| 34 | No accounts, sync or votes yet | They need a server with personal data, running costs and someone responsible. Links and files cover moving a trip | Two people cannot edit the same trip |
