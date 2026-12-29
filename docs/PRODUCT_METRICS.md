# Product metrics

**ATLAS collects no analytics today.** No event below is sent anywhere, and the privacy page says so. This document defines what to measure if the owner approves it. There are no results here because there are none.

## Main metrics

| Metric | Definition | Can be known today |
| --- | --- | --- |
| Time to first useful itinerary | From opening the page to a trip with stops, days and a total | Only in tests. On an emulated slow phone the page is usable after 2.8 s, and building the Japan trip takes about 1 s ([measured](PERFORMANCE_REPORT.md)) |
| Trip completion rate | Trips with every night, leg and day filled and no conflict ÷ trips created | No |
| Scenario adoption rate | Trips where a version or what-if was applied ÷ trips where one was seen | No |
| Percentage of verified trip costs | Amount quoted or paid ÷ total, per trip | **Yes, inside each trip**: Budget and Compare show it |
| User correction rate | Edits that undo or change something ATLAS proposed ÷ proposals applied | No |
| Return rate | Browsers that open a saved trip on another day ÷ browsers with a saved trip | No |
| Successful provider response rate | Provider calls that answered correctly ÷ calls, per provider | Yes, in the local log of the last requests |
| Booking referral conversion | Bookings reported by a partner ÷ links opened | Not applicable: no partner, no permission |
| Cost per completed AI-assisted itinerary | Cost of the tokens ÷ itineraries saved after a proposal | No shared AI exists |

Time spent in the app is not a goal: a shorter plan can be a better one.

## If analytics are approved

- Counters only: `trip_created`, `destination_added`, `provider_answered`, `provider_failed`, `scenario_seen`, `scenario_applied`, `budget_changed`, `trip_exported`, `trip_shared`, `trip_reopened`, `travel_opened`.
- Allowed with them: day, language, screen size class, provider name, number of cities.
- Never: text typed, city names, dates, amounts, identifiers of a person, IP address.
- On the visitor's first visit, one line with a way to refuse. "Do Not Track" and Global Privacy Control count as a no.
- Collected by ATLAS's own Worker (Cloudflare Analytics Engine), with no third-party script. The privacy page changes first.

## Usability protocol

**No session with real travellers has happened.** The checks at the end are internal and are not a substitute.

Five people per round, 30 minutes, on their own phone, no help. Record only with permission and delete after 30 days. Measure: finished or not, time, wrong turns, and whether they can say which numbers are estimates.

| # | Person | Task | Passes when |
| --- | --- | --- | --- |
| 1 | Does not know where to go | "You have $1,500 and 8 days in March. Find something you like." | Opens a trip in 3 minutes and can say why it fits |
| 2 | Couple | "Plan your anniversary in two cities and agree on a budget." | Both say the same total |
| 3 | Backpacker, small budget | "30 days, $1,800. Make it fit." | Finds what to drop and what it saves |
| 4 | Family with two children | "A week for four. Check the rooms." | Notices the number of rooms and the cost per person |
| 5 | Already bought the flights | "Here is your ticket. Build around it." | The flight is saved with its hours and never changes |
| 6 | Comparing destinations | "Japan or Italy, same money?" | Leaves with a choice and a number |
| 7 | Bad connection | "You are on the trip, in airplane mode. Where is your hotel?" | Answers in 20 seconds |
| 8 | Delayed flight | "Your flight is 5 hours late. Fix the trip." | Applies the new plan and can say what moved |

Ask at the end: "What would you still check somewhere else?"

**Internal checks done:** automated tests walk through parts of tasks 2 to 5, 7 and 8, on a computer and on an emulated phone. They show that a path exists, not that a person finds it. Tasks 1 and 6 were only tried by the developer.
