# Test results

Run on 28 December 2026, on an Apple M5 with 16 GB, macOS, Node 26.7 and Playwright's Chromium with the Metal GPU. Only results that were actually obtained are listed.

| Check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | No errors |
| Lint | `npm run lint` | No errors |
| Unit and integration | `npm test` | 174 of 174 passed, 11 files |
| Browser | `npm run e2e` | 33 of 33 passed, 2 minutes |
| Production build | `npm run build` | Succeeds |
| Known vulnerabilities | `npm audit --omit=dev` | 0 |
| Secret scan | Pattern search over tracked files and the built app | None. The only matches are made-up strings in a test |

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

Not run: Duffel with a live token, Viator, Ticketmaster, Anthropic, OpenAI or Google with real keys. The Safari app, Firefox, physical phones.

## Measurements

`npm start`, then `node scripts/measure.ts`, at 1440 x 900 on the machine above. One run, local server, so download time over a network is not included.

| Measure | Value |
| --- | --- |
| First contentful paint | 76 ms |
| DOM ready | 108 ms |
| ATLAS files, compressed | 948 KB in 12 files (map tiles not included) |
| Globe while dragging | 60 FPS, 95% of frames within 17 ms, worst 33 ms |
| Preview flight | 60 FPS, worst frame 17 ms |
| Build the Japan trip, click to screen | 0.5 to 1.0 s |
| Optimize the Japan trip, click to screen | 150 ms |
| Optimizer on the largest sample, 4 stops in Southeast Asia | 332 ms (version 0.1.0) |
| Walking route from Valhalla | 0.3 to 1.0 s |
| JavaScript memory | 115 MB |

The frame rate is limited by the 60 Hz display. Weaker devices were not measured: use **Settings, Map quality, Light** there.

## Problems these checks found and fixed

- An old tab overwrote the trips made in another one.
- "3 to 12 February" was read as leaving on the 12th, and places ATLAS does not know were dropped without a word.
- A saved trip did not reopen offline: the stored scripts were not matched because of a `Vary` header.
- New photo addresses were blocked by the page's own security policy.
- The walking matrix exceeded the public server's 100-pair limit as soon as a city had a full plan.
- The agent read cents as dollars and could propose a $40 budget. Money is now written out for the model, and budgets are given in whole units.
- "Bogotá to Japan" made Bogotá a destination.
- A budget change was missing from the list of proposed changes.
