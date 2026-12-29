# Performance report

29 December 2026. Laboratory numbers from one Apple M5 with 16 GB. **No real phone and no real network were measured**, and there is no data from visitors.

## First visit on a slow phone

Chromium imitating a Pixel 7: 1.6 Mbps, 150 ms of delay, processor slowed 4 times, empty cache. Three runs, a new browser each time, local server.

| | Before (`5e8d96a`) | After (`e2c53ab`) | Goal |
| --- | --- | --- | --- |
| Largest contentful paint | Not recorded locally. 7.0 to 7.5 s on the public site with the older version | **0.64 to 0.78 s** | 2.5 s |
| Question box usable | 6.9 to 7.0 s | **2.8 s** | |
| Delay of the first typing | 1.8 to 2.8 s | **0.04 to 0.37 s** | 0.2 s |
| Layout shift | Not recorded | **0** | 0.1 |
| Downloaded in total | 1,390 KB | 1,165 KB | |

The first typing delay is one interaction while the page still loads, not the INP that Google reports from real visits. **In the worst run it was above the goal.**

Before and after were measured on the same local server. 
## The same phone against findatlas.world

| | Old version, 28 December | New version, 29 December | Goal |
| --- | --- | --- | --- |
| Largest contentful paint | 7.0 to 7.5 s | 0.79, 0.88 and **3.5 s** | 2.5 s |
| Question box usable | 7.0 to 7.6 s | 2.9 to 3.3 s | |
| Delay of the first typing | Not recorded | **1.3 to 2.2 s** | 0.2 s |
| Layout shift | Not recorded | 0.001 | 0.1 |
| Downloaded in total | 1,414 KB | 1,274 KB | |

**Two goals are not met on the real site.** One run of three painted late, and the first typing is slow on a slow phone, much slower than on the local server. The cause was not investigated. The likely one is that the map and the catalogue arrive while the person starts to type.

## What changed

- The first screen no longer waits for the map or for the catalogue of attractions. Both load after it.
- The map engine is its own file, and the globe fades in when ready.
- Measuring error found on the way: later runs seemed to take 8 to 28 s because Chrome kept old connections. Each run now uses a new browser.

## What is downloaded (compressed)

| File | Size | When |
| --- | --- | --- |
| Catalogue of attractions and restaurants | 391 KB | After the first screen |
| MapLibre and its worker | 402 KB | After the first screen, only with WebGL |
| ATLAS | 164 KB | First |
| City data | 88 KB | First |
| React | 67 KB | First |
| AI libraries | Separate file | Only when someone connects their own key |

## In use

`node scripts/measure.ts`, one run on 29 December 2026 at 1440 x 900, on the production build with this work included.

| Measure | Value |
| --- | --- |
| Globe while dragging | 60 frames a second, 95% within 17 ms, worst 33 ms |
| Build the Japan trip, click to screen | 1.0 s (0.5 to 1.0 s the day before) |
| Optimize the Japan trip, click to screen | 121 ms |
| Preview flight | 60 frames a second, worst 17 ms |
| Real walking route | 0.3 to 1.0 s, measured on 28 December 2026 |
| JavaScript memory | 118 MB |

## Not measured

Battery, graphics memory, real phones, and frame rate on weak hardware. **Settings, Map quality, Light** exists for those devices.

## Next

Find what blocks the first typing on the real site. Then, if visits show it matters, split the catalogue by city (391 KB is the largest file), and move the optimizer to a worker if a trip ever takes over 200 ms on a phone.
