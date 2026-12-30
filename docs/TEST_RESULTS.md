# Test results

Run on 29 December 2026: Apple M5 with 16 GB, macOS, Node 26.7. Only results that were actually obtained are listed.

| Check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | No errors |
| Lint | `npm run lint` | No errors |
| Unit and integration | `npm test` | 236 of 236 passed, 14 files |
| Browser | `npm run e2e` | 69 of 69 passed, 4.3 minutes |
| Everything, on GitHub | [Run of 29 December 2026](https://github.com/juanesuarezr/atlas/actions/runs/52642095343) | Types, lint, 236 unit tests, and 68 browser tests passed. 1 skipped: its Firefox has no 3D |
| Production build | `npm run build` | Succeeds |
| Cloudflare program, on this computer | `wrangler dev` | See below |
| Known vulnerabilities | `npm audit` | 0 |
| Secret scan | Pattern search over tracked files and the built app | None. The only matches are made-up strings in a test |

## Four kinds of test, kept apart

| Kind | What it proves | What was run |
| --- | --- | --- |
| **Simulated** | ATLAS reacts well to an answer we wrote. Nothing about the provider | All automated tests of Duffel, Viator, Ticketmaster, Kiwi.com, trivago, Transitous and the AI |
| **Sandbox** | The provider accepts our requests in its test system | Duffel, 27 December 2026: five searches and one refreshed offer |
| **Live** | The real service answered through ATLAS | 27 to 29 December 2026: Valhalla, Open-Meteo (weather and cities), Frankfurter, Transitous, Overpass, Wikivoyage, Kiwi.com, trivago, Gemini, Claude Code, Codex. By hand, not repeated automatically |
| **Production** | The public site behaves | 29 December 2026, after publishing: every page and file of the list in [Deployment](DEPLOYMENT.md), a trip to Tokyo, Osaka and Nara built on a computer and on an emulated phone without errors, live weather and city search, 403 for another origin, 503 for the AI |

## Browsers

| Browser | What ran |
| --- | --- |
| Chromium 1440 x 900 | Every desktop test |
| Firefox 1440 x 900 | Journey, market and failures |
| Chromium imitating a phone and a tablet | Screens of 390 and 820 px |
| WebKit imitating an iPhone 15 | The one-thing-at-a-time layout |

**No physical phone, no Safari app, no screen reader.**

## The twelve scenarios

In `tests/unit/scenarios.test.ts`. "Also in a browser" names the test that does it on screen.

| | Scenario | Passes when | Also in a browser |
| --- | --- | --- | --- |
| A | Japan, 15 days, $3,500 | Inside the budget, four or more explained versions, every amount marked, unknown costs listed | Whole journey |
| B | Five European cities by train | Three or more legs by train, all marked as estimates | Departures chosen (simulated) |
| C | Two adults, two children | Four travellers, enough rooms, cost per person | |
| D | Booked flight, hotel and tour | Identical in every version | Locked flight |
| E | Four cities, $600, never more | No version claims to fit, and there are ways out | |
| F | Dates change after choosing hotels | Every price expires, real part of the budget is zero | |
| G | No providers | Complete plan, no invented hotel, no link to buy | API down, provider failing |
| H | From computer to phone | Same cities, plans and total by link and by file | Shared link in a clean browser |
| I | Offline | The saved trip reads whole | Reload with no connection |
| J | Orders hidden in a file | They stay as text, and unsafe links are refused | |
| K | Date line, several zones, unknown city | Lines and hours are right, and Nara can be added | A city found by name |
| L | Money | Whole cents, parts add up, the unknown is listed | Same balance on two screens |

Three more: 40 trips with 6 random edits stay valid, the same city twice, and adding a city re-fits the plans.

## What the tests cover

- **Geographic**: distances, great circles, the antimeridian, time-zone mapping, polylines.
- **Financial**: conversion, rounding, shared, per-person and per-night costs, fees, duplicates, totals, limits.
- **Scheduling**: zones, daylight saving, overnight flights, buffers, opening hours, conflicts, locks.
- **Optimization**: answers compared with an independent brute-force search on real trips, impossible budgets with fixes that work, locks, ordering.
- **Providers**: rejected keys, timeouts, rate limits, partial and unreadable answers, expiry, duplicates, missing fields, matrix splitting. Duffel, Kiwi.com and trivago use simulated responses.
- **Agent**: schemas, refused actions, hidden instructions in data, locks, budget figures, approval, model failure, step limit. Uses a scripted model.
- **Browser**: the 17-step journey in `tests/e2e/journey.spec.ts` (open, explore, create, an own flight price and an own stay, destinations, itinerary, edits with undo, conflict, optimize, compare, budget, preview, save, reload, restore, export and import), a second trip around Europe, approval, locked flight, API down, failing provider, failing route, missing keys, no WebGL, damaged data, offline reload, keyboard only, Spanish, and every screen at 390 px and 820 px. The phone layout (panel, map and question, one at a time) also runs on WebKit, the engine of every iPhone browser, at 393 x 675 px.
- **Trust**: a trip made in another tab survives, Back and Forward stay inside the app, the balance is the same in Budget and Travel, date ranges, exclusions and unknown words in requests, and every edit ATLAS suggests works when typed.
- **Travel market**: display currency by country, whole route from the marketplace to a saved plan, ready routes, recommended transport, timetable answers (simulated), events and tours (simulated), booking files, header never covered.
- **Public copy**: other addresses and origins refused, owner controls absent, limits per visitor with forged addresses, daily AI limit, personal-use prices kept off. Then checked on the real site at findatlas.world: a trip built, shared and opened on a phone-sized screen, live weather, rates, routes and timetables, and 25 flight searches in a row within the processor limit of the free plan.
- **Sharing**: the same plan arrives, personal details removed on both ends, damaged and oversized links refused, opened in a second clean browser.
- **Accessibility**: axe finds no WCAG 2.2 A or AA failures on 13 screens and dialogs and every tab of a city page. Automatic checks find only part of the possible problems. No screen-reader session was done.

Every browser test also fails on an uncaught error or an unexpected console error.

## Checked by hand

- The Japan request, start to preview, in the production build: $3,440 estimated of $3,500, no conflicts, with cheaper, faster and more comfortable versions to compare.
- Live answers through the app: walking route, walking matrix, 20-minute walking area, road route with elevation, forecast and exchange rates.
- The agent with real plans, on this computer: created an Italy trip from one Spanish sentence, moved the Colosseum and answered what to do if it rains. Claude took 6 to 8 seconds per answer, ChatGPT 10 to 16. A free Gemini key took 1 to 9 seconds once a model with room was found; one run failed because both were full.
- Isolation: both programs were asked to read a canary file, and Codex also to write a file and open a website. All attempts failed. Stopping an answer ends the program.
- The agent with a real local model (Ollama, `qwen2.5:3b`): created the Japan trip and changed its budget, both as proposals. 26 to 29 seconds for the trip, about 10 seconds for the edit. Its wording is unreliable; the listed changes are not, because ATLAS calculates them.

- Real departures from Transitous between Madrid and Barcelona, and lines inside a city.

- Duffel with a test token: five searches and one refreshed offer.

- Real flights from Kiwi.com and hotels from trivago through the app, in Spanish: a Bogotá, Madrid and Rome trip with a real flight and two real hotels, and the hotels of Cartagena. Flights took 1 to 6 seconds, hotels 1 to 9. One link of each site was opened.

- The Cloudflare program with the final files, in `wrangler dev`: a trip to Tokyo, Osaka and Nara built without errors, live city search, weather and rates, 403 for another origin, 503 for the AI, and 429 after 120 requests in a minute.

- Keys invented on purpose against Google and Anthropic from the page: both refused them in a way ATLAS could explain.

Not run: Duffel with a live token, Viator, Ticketmaster, and Claude or OpenAI with real keys. A working key inside the tab. The Safari app, physical phones, a rollback on Cloudflare.

## The first run on GitHub

GitHub's machines have no graphics card. Four tests failed there and not here:

- **A real fault.** Sending the camera where it already was, for example by opening a city and then changing tab, broke the movement with an error. Fixed, with a test that failed before.
- **A real fault, small.** With reduced motion, every change still took one frame. On a slow machine the question bar stayed under the timeline for that frame. Fixed, with a test that failed before.
- **Time.** The full journey did not fit in two minutes when the processor draws the globe. Limits are longer on GitHub only.
- **No 3D in its Firefox.** ATLAS showed its message and kept working. On GitHub only, that journey expects the message instead of the globe, and the camera test is skipped.

The same conditions were imitated here (Chromium drawing by processor, Firefox without WebGL): 42 passed and 1 skipped.

## Measurements

In the [performance report](PERFORMANCE_REPORT.md).

## Problems these checks found and fixed

- An old tab overwrote the trips made in another one.
- "3 to 12 February" was read as leaving on the 12th, and places ATLAS does not know were dropped without a word.
- A saved trip did not reopen offline: the stored scripts were not matched because of a `Vary` header.
- New photo addresses were blocked by the page's own security policy.
- The walking matrix exceeded the public server's 100-pair limit as soon as a city had a full plan.
- The agent read cents as dollars and could propose a $40 budget. Money is now written out for the model, and budgets are given in whole units.
- "Bogotá to Japan" made Bogotá a destination.
- A budget change was missing from the list of proposed changes.
- Adding a city left 10 to 17 plans clashing. They now move to a free slot.
- A proposal hid its new cost after the eighth change.
- Firefox refused a library that tried to build code from text.
- In the delay report, "no visible change" was shown when only hours moved.
