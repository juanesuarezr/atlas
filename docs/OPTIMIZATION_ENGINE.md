# Optimization engine

`src/domain/optimize.ts`. It runs in the browser, offline, with no AI.

## What it decides

Order of the cities, transport between them, flight option on each end and comfort level of the stays. It compares three things at once: **cost, travel minutes and strain**.

Strain is ATLAS's own number for tiredness: connections, nights in the air, changes of transport and simpler stays add to it. It ranks options, it is not a medical or official scale.

## Exact or approximate

| Part | Method | Answer |
| --- | --- | --- |
| Order and transport, up to 9 cities | Held-Karp dynamic programming, keeping every plan that no other beats on all three measures (Pareto front) | **Exact for the options given** |
| Stays | Pareto front over three levels per city | **Exact for the options given** |
| Order of a day, up to 9 activities | Branch and bound with opening hours and meal times | **Exact**, over estimated walking and transit times |
| Which activities fill the free time | Interest, popularity and closeness, one at a time | Heuristic |
| Moving what no longer fits | Reorder the day, then the first free slot | Heuristic. What fits nowhere stays, and is shown as a conflict |
| 10 cities or more | Not attempted | It says so |

"Best" always means **among the options ATLAS has**. Without live prices those are estimates, so the result is good for comparing routes and pace, not for choosing what to buy. The screen says the same. Every version shows how much of its cost somebody really quoted.

Known simplifications: connections between cities are priced for the first day of the trip, and walking times inside a day are estimates until a real route is asked for.

## Never broken

- A locked or paid flight, stay, connection or activity, and any confirmed booking.
- A real price: it is not replaced by an estimate.
- A strict budget: when nothing fits, it returns no plan and offers ways out (raise the budget, skip a city, fewer days), each with its saving.
- Step-free access where the map knows it.

## Preferences

A preferred transport is used wherever it exists. Budget, when not strict, limits "balanced" and "most time there" but not the others. Interests order the activities.

## Versions

| Version | Looks for |
| --- | --- |
| Cheapest | Least money |
| Fastest | Fewest hours moving |
| Comfort | Least strain |
| Most time there | Most hours between 09:00 and 21:00 at the destinations, then price |
| Balanced | The three measures equally, inside the budget |
| Custom | The weights you set |
| Original | Yours, never overwritten |

Two versions that turn out equal appear once. Differences (money, hours, connections, order) are subtractions between two plans.

## What if

Each chip runs a normal command on a copy. Several add up. The result is a proposal: apply it, keep it as a version, or discard it. Offered: travellers, days, a week later, budget +10%, by train, stay level, without a city. Anything else can be typed, for example "3 nights in Rome".

There is no "maximum hours of transport" limit yet: *fastest* and the custom weights cover part of it.

## Where should I stay

With real hotels: price of the whole stay plus the local transport your own plans need from there. Without them: the area within a 20 minute walk of the plans, from real streets (Valhalla), and how many plans fall inside. There is no safety or quality score for neighbourhoods, because no open source supports one.

## How it is checked

- An independent brute-force search over every order and transport of real trips gives the same answers.
- 40 random trips with 6 random edits each always stay valid, with whole-cent totals.
- Impossible budgets, locks, time zones, daylight saving, midnight, repeated cities, expired prices and missing data have their own tests.

Dynamic programming was kept: up to 9 cities it takes well under half a second. Constraint solvers would add megabytes for the same answer.
