# Product audit

29 December 2026. Audited: the repository at `a7e5832`, the public site at that version, and the app in a real browser. Every P0 and P1 finding was reproduced before it was changed. Commits are on the branch `transform`.

**Severity.** P0 can make someone lose money or trust a false number. P1 blocks the main job. P2 limits reach or continuity. P3 is polish.

## Baseline

| Measure at `a7e5832` | Value |
| --- | --- |
| Public site, emulated phone (1.6 Mbps, 150 ms, processor slowed 4 times) | First paint 784 to 1,100 ms, LCP 7.0 to 7.5 s, usable after 7.0 to 7.6 s, 1,414 KB |
| Security headers on the public site | CSP, HSTS, nosniff and referrer policy present. `http://` answers 200 without redirecting |
| Search engines | No sitemap (404), no canonical address, no Open Graph |
| AI on the public site | Off. `/api/agent` answers 503 `not-configured`, because the Worker passes no model |
| Known vulnerabilities in what ships | 0 (`npm audit --omit=dev`). This says nothing about ATLAS's own code |

## What worked where

| Feature | On your computer | Public site | Data |
| --- | --- | --- | --- |
| Globe, planner, budget, optimizer, scenarios, preview, export, offline | Yes | Yes | Bundled and estimates |
| Weather, exchange rates, roads, walking routes, timetables | Yes | Yes | Real services |
| Places along a road | Yes | Often too busy | Real service |
| Flight and hotel prices | With `ATLAS_REAL_PRICES=on` or a Duffel token | No, permission is missing | Estimates otherwise |
| Tour and event listings | With keys. Never tried with a real one | No | Links only otherwise |
| AI agent | Yes | No | Your plan or key |

## P0, trust

| # | Finding and evidence | Impact | Solution | Accepted when | State |
| --- | --- | --- | --- | --- | --- |
| 1 | A hotel price stayed after changing dates or people | The budget shows money that no longer exists | Prices remember the dates, nights and party they were asked for, and expire with them | Scenario F | Fixed `da146f0` |
| 2 | "Settle" and suggested fixes moved confirmed bookings | A plan that contradicts a ticket | A confirmed or paid item is held like a locked one | Scenario D | Fixed `da146f0` |
| 3 | The optimizer replaced a real unlocked flight with an estimate | A real price disappears without a word | Only invented flights and stays may be replaced | Scenario D, `optimize.test.ts` | Fixed `da146f0` |
| 4 | "2 adults and two kids" gave no children, "4 people including 2 children" gave six | Wrong price for a family | Reader rewritten for these forms | Scenario C, `planner.test.ts` | Fixed `da146f0` |
| 5 | "By train" was ignored without saying so | The traveller believes they were heard | A preference on the trip that legs and optimizer respect | Scenario B | Fixed `da146f0` |
| 6 | Travel between cities ignored time zones, and overnight flights were counted in UTC | Wrong arrival times | Local clocks at both ends | `geo-time-money.test.ts` | Fixed `da146f0` |
| 7 | The hours of an estimated flight looked like real ones next to a price typed by the traveller | A missed flight | Marked as guessed. The traveller can type the real ones | `trip.test.ts` | Fixed `da146f0` |
| 8 | Plans above the budget were shown without saying so | "Best plan" that nobody can pay | Said in the comparison, with ways out | Scenario E | Fixed `da146f0` |
| 9 | Adding a city left 10 to 17 clashing plans on the trip | The plan is broken after the most common edit | Displaced plans move to a free slot at once | `scenarios.test.ts` | Fixed `da46d97` |
| 10 | A proposal showed 8 changes and dropped the rest without saying so. The new cost came last, so it was often the one missing | People approve without seeing the price | Cost, hours and what no longer fits come first. The rest is folded, with its number | `trust.test.ts` | Fixed, last commit of the branch |

## P1, core product

| # | Finding and evidence | Solution | Accepted when | State |
| --- | --- | --- | --- | --- |
| 11 | "Add Nara" did nothing: only 126 cities existed | Any city by name, with its own time zone, airports and places | Scenario K, `market.spec.ts` | Fixed `81ca3d6` |
| 12 | Six sections in the header for one trip | Three moments: Explore, Plan, Travel | `journey.spec.ts` | Fixed `5e8d96a` |
| 13 | No way to ask "what if" without editing the trip | Changes add up as a proposal, kept as a scenario or discarded | `market.spec.ts` | Fixed `5e8d96a` |
| 14 | Nothing helped when a flight was late | Report a delay or a closed place, see what moves, approve | `market.spec.ts` | Fixed `5e8d96a` |
| 15 | 7 seconds before the page answered on a slow phone | Catalogue and map load after the first screen | [Performance](PERFORMANCE_REPORT.md) | Fixed `e2c53ab` |
| 16 | No AI for visitors | Their own Gemini or Claude key, used from their tab | `public.spec.ts`. Not tried with a real key in the tab | Partly `e2c53ab` |
| 17 | "Where should I stay" was empty without a hotel provider | The area within a 20 minute walk of the plans | `market.spec.ts` | Fixed `d89afbf` |
| 18 | Shared AI paid by ATLAS | Designed, not built: needs a budget and permission | [AI](AI_ARCHITECTURE.md) | Blocked |

## P2, continuity and reach

| # | Finding | State |
| --- | --- | --- |
| 19 | Search engines saw one empty page | Fixed `5859d88`: a page per ready route in two languages, sitemap, canonical address, share image |
| 20 | Firefox never tested, and its security policy blocked one library | Fixed `d89afbf` |
| 21 | No accounts, sync, voting or shared editing | Open. Needs a server that stores trips. A file or a link moves a trip today |
| 22 | No product analytics | Open on purpose. [Metrics](PRODUCT_METRICS.md) are defined, nothing is collected |
| 23 | `http://` does not redirect to `https://` | Open. One switch in Cloudflare, waiting for the owner. HSTS protects from the second visit |

## P3

Light theme, more weather layers, richer preview scenes. Not started: none of them changes a decision about a trip.

## Removed

The separate Compare and Budget sections of the header (now inside Plan), and the emergency row when the number is unknown. No working feature was dropped.
