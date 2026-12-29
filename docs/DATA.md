# Data sources and licences

The MIT licence covers ATLAS's own code. Everything here keeps its own terms. `data/manifest.json` records the build date, counts and any source that failed.

## Bundled in `data/`

| File | Content | Source | Licence |
| --- | --- | --- | --- |
| `places.json` | Attractions: name, position, category, short description, official site | [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | CC0 |
| `places.json` | Opening hours, wheelchair access | [OpenStreetMap](https://www.openstreetmap.org/copyright) through Overpass | ODbL 1.0 |
| `places.json` | Photo address, author and licence. The photo itself is loaded from Wikimedia, not bundled | [Wikimedia Commons](https://commons.wikimedia.org) | Per photo, shown under each one |
| `restaurants.json` | Restaurants and cafes: position, cuisine, diet, hours | OpenStreetMap | ODbL 1.0 |
| `ground.json` | Rail and road geometry between sample cities | OpenStreetMap through BRouter and Valhalla | ODbL 1.0 |
| `airports.json` | The airports ATLAS uses, and every large airport with scheduled flights | [OurAirports](https://ourairports.com/data/) | Public domain |
| `cities.json` | Monthly climate, 2023 to 2025 averages | [Open-Meteo archive](https://open-meteo.com/en/docs/historical-weather-api) (ERA5) | CC BY 4.0 |
| `rates.json` | Fallback exchange rates with their date | [Frankfurter](https://frankfurter.dev) | Central bank reference rates |
| `seed.ts` | Cities, tags, typical daily costs, intercity times and fares | Written for ATLAS. Costs and fares are **rough planning estimates** | MIT |
| `countries.ts` | Currency, plugs, emergency numbers, official entry links | Compiled for ATLAS, links reviewed on the date in the file | MIT |

`places.json`, `restaurants.json` and `ground.json` contain material from OpenStreetMap, © OpenStreetMap contributors. If you publish a modified version of those files, share it under the ODbL.

Flight and accommodation estimates come from formulas in `src/domain/providers.ts`. They are not derived from any travel company's data and carry no airline or hotel names.

## Bundled in `public/`

| File | Content | Source | Licence |
| --- | --- | --- | --- |
| `guide/<city>.json` | Activities, operators, food, stays and shops, shortened | [Wikivoyage](https://en.wikivoyage.org/wiki/Wikivoyage:Copyleft) | CC BY-SA 4.0. Each city page links to its article, where the authors are listed |
| `places.es.json` | Spanish names of attractions | Wikidata | CC0 |

If you publish a modified version of the guide files, share it under the same licence.

## Asked for while you use it

Cities outside the bundled list come from [GeoNames](https://www.geonames.org) (CC BY 4.0) through Open-Meteo, and their recommendations from the Wikivoyage article, with the same credit.

## Map layers, loaded while you use it

| Layer | Source | Terms |
| --- | --- | --- |
| Whole Earth | NASA Blue Marble through [GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) | Public domain |
| Regional imagery | [Sentinel-2 cloudless 2016 by EOX](https://s2maps.eu), modified Copernicus Sentinel data | CC BY 4.0 for the 2016 mosaic. Later years are non-commercial, so they are not used |
| Streets, labels, buildings, rail | [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, data © OpenStreetMap | ODbL, attribution required |
| Rain | NASA IMERG through GIBS | Public domain |
| Terrain | [Terrain Tiles on AWS](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | Per source, credited |

Tiles are never stored by ATLAS. Credits stay on the map. On small screens they fold behind the (i) button.

## Rebuilding

`npm run data` downloads the places and `node scripts/build-guide.ts` the city guides, slowly on purpose. Both cache raw answers in `.cache/`. Public servers time out at times. What fails is listed in the manifest, and rerunning continues from the cache.

## Dependency licences

Runtime packages are MIT, ISC, BSD or Apache-2.0, plus the Geologica typeface under the SIL Open Font License 1.1. MPL-2.0 (axe-core, lightningcss) and CC BY 4.0 (caniuse-lite) appear only in development tools and are not shipped.
