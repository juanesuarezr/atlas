# Implementation progress

29 December 2026. Everything marked as done is on the [public site](https://findatlas.world) since that day.

| Phase of the plan | State | What exists | What is missing |
| --- | --- | --- | --- |
| Audit and competition | Done | [Audit](PRODUCT_AUDIT.md), [analysis](COMPETITIVE_ANALYSIS.md) from public sources | Hands-on comparison of the other products |
| Strategy and three moments | Done | Explore, Plan, Travel | |
| Trusted data | Done for what is connected | Six states for each price, prices that expire with their terms, any city in the world | Real prices on the public site: permission from Kiwi.com and trivago, or a contract |
| Optimizer, scenarios, what-if | Done | [Engine](OPTIMIZATION_ENGINE.md), five versions plus your own weights | Limit of transport hours, live prices inside the search |
| Where to stay | Partly | Ranking with a hotel provider, walking area without one | Hotels on the public site |
| Experience and phone | Done, not tried by travellers | [Design system](DESIGN_SYSTEM.md), phone layout of its own, works without WebGL | Sessions with people, real phones, a screen reader |
| AI | Partly | 43 tools with approval, a visitor's own key in their tab | [Shared AI](AI_ARCHITECTURE.md): needs a budget |
| Trip in progress | Done with your reports | Next activity, files, expenses, offline, delays and closures | Live flight status: needs a paid source |
| Sync, groups, votes | Not started | Copy by link or file | A server for trips, and permission to run it |
| Search engines and sharing | Done | 24 route pages, site map, share image | |
| Analytics | Not started on purpose | [Definitions](PRODUCT_METRICS.md) | Permission |
| Speed, security, tests | Done in the laboratory | [Performance](PERFORMANCE_REPORT.md), [security](SECURITY_REVIEW.md), [tests](TEST_RESULTS.md) | Real visits, an outside review |

## Commits

| Commit | What |
| --- | --- |
| `da146f0` | Prices expire with their terms, bookings never move, local clocks |
| `81ca3d6` | Any city in the world |
| `5e8d96a` | Three moments, what-if, delays |
| `e2c53ab` | Faster first screen, own AI in the tab |
| `5859d88` | Pages for search engines |
| `d89afbf` | Walking area, Firefox |
| `da46d97` | Twelve scenarios as tests, adding a city re-fits the plans |
| Last one of the branch | Proposals say the cost first, documents and screenshots |

## Next, in this order

1. The first typing takes 1.3 to 2.2 s on a slow phone on the real site: see [performance](PERFORMANCE_REPORT.md).
2. Ask Kiwi.com and trivago for permission. Nothing else would change the product as much.
3. Five sessions with travellers.
4. Decide on a server for trips (sync and groups) with what those sessions say.
