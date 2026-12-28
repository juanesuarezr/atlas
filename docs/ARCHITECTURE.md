# Architecture

One TypeScript package, three folders. No build step for the server: Node runs the TypeScript files.

| Folder | Role | May import |
| --- | --- | --- |
| `src/domain` | Trip model, budget, schedule, optimizer, planner, commands, exports. Pure functions. | `data` |
| `src/server` | Local API (Hono): provider adapters, retries, cache, limits, AI agent | `domain` |
| `src/web` | React panels, zustand store, MapLibre world | `domain`, types from `server` |
| `data` | Seed, generated datasets, country facts | nothing |

```
 words, buttons, drag        AI agent (server draft)
          \                    /
           COMMANDS (zod schemas, locks)      src/domain/commands.ts
                     |
                   Trip  ->  budget, conflicts, days, optimizer
                     |
     store: undo, versions, localStorage      src/web/store.ts
        /            |             \
     panels       world          preview
```

**One trip, many views.** Explore, Plan, Compare, Budget, Preview and Travel read the same `Trip`. Costs, schedules and conflicts are calculated from it each time and never stored, so they cannot go stale.

**World.** `src/web/world/engine.ts` owns the MapLibre globe, camera and layers. `arcs.ts` is a WebGL 2 layer that lifts great circles off the surface with the projection code MapLibre supplies. `View.tsx` turns trip state into a scene. Panels never touch the map except through these functions. Without WebGL 2 the panels work alone.

**Optimizer.** `src/domain/optimize.ts`. States are (visited cities, last city) and keep every plan not beaten on cost, time and strain at once (label-setting over subsets). Stays add their own cost and comfort frontier. It is exact for the options supplied, up to 9 stops, and says so. Ordering inside a day is branch and bound up to 9 activities. Choosing which activities fill free time is a heuristic and is labelled as one.

**Search.** `searchFlights` asks every configured provider in parallel with a time limit, merges true duplicates only, and reports each provider's result. Sorting and filtering happen in the browser and never search again. A new search cancels the last one.

**City pages.** `src/web/panels/Market.tsx` joins the bundled guide (`public/guide`, loaded per city), attractions, tours and events. `Ways.tsx` compares the ways to travel a leg: the advice is calculated in `adviseLegs`, the departures come from `/api/transit`.

**Agent.** `src/server/agent.ts` runs the model with the commands as tools against a draft, streams progress, checks locks, and returns a proposal. The browser applies it only when the traveller accepts.

**Saved data.** `atlas.v1` in local storage, validated trip by trip. `SCHEMA_VERSION` and `migrate()` in `src/domain/export.ts` handle older files. Cloud sync can later store the same JSON per trip; nothing depends on it today.
