import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

export const COLORS = { ink: '#0a0f12', land: '#172023', sea: '#0d2733', park: '#1c2f26', building: '#33403f', road: '#4b5a5a', sun: '#ffb454', seaLight: '#6cc3dd', paper: '#eef0ea', coral: '#ff7a5c', moss: '#94c78e' }
const font = ['Noto Sans Regular'], bold = ['Noto Sans Bold']
const name: any = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]
const empty = { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } }
const halo = { 'text-halo-color': 'rgba(6,10,12,.85)', 'text-halo-width': 1.3 }

export const ATTRIBUTION = {
  blue: 'NASA Blue Marble, GIBS',
  satellite: '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2016 by EOX</a> (Copernicus Sentinel data), CC BY 4.0',
  rain: 'NASA GPM IMERG, GIBS',
  osm: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © OpenMapTiles, data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  dem: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain: Mapzen, USGS, others</a>',
}

const vector = (l: Record<string, unknown>) => ({ source: 'osm', ...l }) as unknown as LayerSpecification
export function style(): StyleSpecification {
  return {
    version: 8, projection: { type: 'globe' }, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky: { 'sky-color': '#0b1a24', 'horizon-color': '#6fa7bd', 'fog-color': '#0a1318', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.9, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.85, 8, 0] },
    light: { anchor: 'viewport', color: '#fff1d6', intensity: 0.35, position: [1.4, 210, 35] },
    sources: {
      blue: { type: 'raster', tileSize: 256, maxzoom: 8, tiles: ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg'], attribution: ATTRIBUTION.blue },
      satellite: { type: 'raster', tileSize: 256, minzoom: 6, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], attribution: ATTRIBUTION.satellite },
      rain: { type: 'raster', tileSize: 256, maxzoom: 6, tiles: ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png'], attribution: ATTRIBUTION.rain },
      osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: ATTRIBUTION.osm },
      dem: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 13, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], attribution: ATTRIBUTION.dem },
      shade: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 13, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] },
      night: empty, graticule: empty, ground: empty, area: empty, local: empty, airports: empty, cities: empty, stays: empty, items: empty, focus: empty,
      places: { ...empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 14 }, food: { ...empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 15 },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': ['interpolate', ['linear'], ['zoom'], 5, '#0b2230', 11, COLORS.land] } },
      { id: 'blue', type: 'raster', source: 'blue', paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 10, 1, 11, 0], 'raster-saturation': 0.02, 'raster-contrast': 0, 'raster-brightness-min': 0.11, 'raster-brightness-max': 1, 'raster-fade-duration': 250 } },
      { id: 'satellite', type: 'raster', source: 'satellite', minzoom: 7, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 7.2, 0, 8.6, 0.95, 10, 0.9, 11.2, 0.05], 'raster-saturation': -0.22, 'raster-brightness-max': 0.82, 'raster-contrast': 0.06 } },
      { id: 'hillshade', type: 'hillshade', source: 'shade', minzoom: 7, paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 11, 0.28, 12.6, 0.1], 'hillshade-shadow-color': '#04090b', 'hillshade-highlight-color': '#ffe2b0', 'hillshade-accent-color': '#0a1417' } },
      vector({ id: 'park', type: 'fill', 'source-layer': 'park', minzoom: 9, paint: { 'fill-color': COLORS.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0, 11.2, 0.9] } }),
      vector({ id: 'wood', type: 'fill', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]], minzoom: 9, paint: { 'fill-color': COLORS.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0, 11.2, 0.75] } }),
      vector({ id: 'water', type: 'fill', 'source-layer': 'water', minzoom: 9, paint: { 'fill-color': COLORS.sea, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9.8, 0, 11, 1] } }),
      { id: 'night', type: 'fill', source: 'night', paint: { 'fill-color': '#02060c', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.13, 6, 0], 'fill-antialias': false } },
      { id: 'graticule', type: 'line', source: 'graticule', layout: { visibility: 'none' }, paint: { 'line-color': COLORS.paper, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.16, 7, 0.05], 'line-width': 0.6 } },
      vector({ id: 'road-minor', type: 'line', 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'path', 'pedestrian', 'tertiary']]], paint: { 'line-color': COLORS.road, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 13.4, 0.5], 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 0.4, 17, 5] } }),
      vector({ id: 'road-major', type: 'line', 'source-layer': 'transportation', minzoom: 7, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]], paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 8, '#d9c9a3', 14, '#6f7a72'], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.12, 12, 0.4, 14, 0.85], 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 7, 0.5, 13, 1.6, 17, 9] } }),
      vector({ id: 'transit', type: 'line', 'source-layer': 'transportation', minzoom: 6, filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], paint: { 'line-color': '#b9d6df', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.16, 12, 0.42], 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 15, 1.6], 'line-dasharray': [3, 1.6] } }),
      vector({ id: 'ferries', type: 'line', 'source-layer': 'transportation', minzoom: 5, filter: ['==', ['get', 'class'], 'ferry'], layout: { visibility: 'none' }, paint: { 'line-color': COLORS.seaLight, 'line-width': 1.6, 'line-dasharray': [4, 2] } }),
      vector({ id: 'cycling', type: 'line', 'source-layer': 'transportation', minzoom: 11, filter: ['any', ['==', ['get', 'subclass'], 'cycleway'], ['==', ['get', 'bicycle'], 'designated']], layout: { visibility: 'none' }, paint: { 'line-color': COLORS.moss, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 16, 3.5] } }),
      { id: 'rain', type: 'raster', source: 'rain', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.75 } },
      vector({ id: 'border', type: 'line', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': COLORS.paper, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.2, 5, 0.42], 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.4, 6, 1.1] } }),
      { id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': COLORS.seaLight, 'fill-opacity': 0.13, 'fill-outline-color': COLORS.seaLight } },
      vector({ id: 'buildings', type: 'fill-extrusion', 'source-layer': 'building', minzoom: 13.2, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 0, '#273130', 60, '#40504d', 200, '#6b7a72'], 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.2, 0, 14.4, ['coalesce', ['get', 'render_height'], 5]], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.88 } }),
      { id: 'ground-case', type: 'line', source: 'ground', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#05090b', 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 3, 12, 8] } },
      { id: 'ground', type: 'line', source: 'ground', filter: ['!', ['get', 'schematic']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-opacity': ['get', 'alpha'], 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.8, 12, 4.5] } },
      { id: 'ground-dash', type: 'line', source: 'ground', filter: ['get', 'schematic'], layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-opacity': ['get', 'alpha'], 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.8, 12, 4], 'line-dasharray': [1.6, 1.4] } },
      { id: 'local', type: 'line', source: 'local', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': COLORS.sun, 'line-width': 3.5, 'line-opacity': 0.9 } },
      { id: 'airports', type: 'circle', source: 'airports', minzoom: 2.2, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 1.8, 8, 5], 'circle-color': '#0b1216', 'circle-stroke-color': '#bcd8e0', 'circle-stroke-width': 1.2, 'circle-opacity': 0.9 } },
      { id: 'airport-code', type: 'symbol', source: 'airports', minzoom: 4.2, layout: { 'text-field': ['get', 'code'], 'text-font': font, 'text-size': 10.5, 'text-offset': [0, 1.1], 'text-letter-spacing': 0.06 }, paint: { 'text-color': '#bcd8e0', ...halo } },
      vector({ id: 'country-label', type: 'symbol', 'source-layer': 'place', maxzoom: 7, filter: ['all', ['==', ['get', 'class'], 'country'], ['<=', ['get', 'rank'], 3]], layout: { 'text-field': name, 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, 9.5, 5, 14], 'text-letter-spacing': 0.14, 'text-transform': 'uppercase', 'text-max-width': 7 }, paint: { 'text-color': 'rgba(238,240,234,.72)', 'text-opacity': ['interpolate', ['linear'], ['zoom'], 2.1, 0, 2.7, 1], ...halo } }),
      vector({ id: 'city-label', type: 'symbol', 'source-layer': 'place', minzoom: 3.4, maxzoom: 13, filter: ['all', ['==', ['get', 'class'], 'city'], ['<=', ['coalesce', ['get', 'rank'], 20], 9]], layout: { 'text-field': name, 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10.5, 9, 14] }, paint: { 'text-color': 'rgba(238,240,234,.8)', ...halo } }),
      vector({ id: 'area-label', type: 'symbol', 'source-layer': 'place', minzoom: 11.5, filter: ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood', 'town']]], layout: { 'text-field': name, 'text-font': font, 'text-size': 11.5, 'text-letter-spacing': 0.1, 'text-transform': 'uppercase', 'text-max-width': 8 }, paint: { 'text-color': 'rgba(200,212,208,.75)', ...halo } }),
      vector({ id: 'road-label', type: 'symbol', 'source-layer': 'transportation_name', minzoom: 14.5, layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': font, 'text-size': 11 }, paint: { 'text-color': 'rgba(214,220,214,.7)', ...halo } }),
      ...(['places', 'food'] as const).flatMap((s): LayerSpecification[] => {
        const c = s === 'places' ? COLORS.moss : '#e7a08a'
        return [
          { id: `${s}-cluster`, type: 'circle', source: s, filter: ['has', 'point_count'], minzoom: 9, paint: { 'circle-radius': ['step', ['get', 'point_count'], 12, 6, 15, 14, 19], 'circle-color': '#0e1619', 'circle-stroke-color': c, 'circle-stroke-width': 1.4, 'circle-opacity': 0.92 } },
          { id: `${s}-count`, type: 'symbol', source: s, filter: ['has', 'point_count'], minzoom: 9, layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': bold, 'text-size': 11 }, paint: { 'text-color': COLORS.paper } },
          { id: s, type: 'circle', source: s, filter: ['!', ['has', 'point_count']], minzoom: 9, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 7], 'circle-color': c, 'circle-stroke-color': '#0a0f12', 'circle-stroke-width': 1.6 } },
          { id: `${s}-name`, type: 'symbol', source: s, filter: ['!', ['has', 'point_count']], minzoom: 12.5, layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 11.5, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': c, ...halo } },
        ]
      }),
      { id: 'stays', type: 'symbol', source: 'stays', minzoom: 9, layout: { 'text-field': ['get', 'label'], 'text-font': bold, 'text-size': 13, 'text-allow-overlap': ['step', ['zoom'], false, 12, true], 'symbol-sort-key': ['get', 'order'] }, paint: { 'text-color': ['case', ['get', 'selected'], '#0a0f12', COLORS.paper], 'text-halo-color': ['case', ['get', 'selected'], COLORS.sun, '#1c4657'], 'text-halo-width': 6 } },
      { id: 'items', type: 'circle', source: 'items', minzoom: 8, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5, 14, 12], 'circle-color': ['case', ['get', 'active'], COLORS.sun, '#f1eee2'], 'circle-stroke-color': '#0a0f12', 'circle-stroke-width': 2 } },
      { id: 'items-n', type: 'symbol', source: 'items', minzoom: 11, layout: { 'text-field': ['get', 'n'], 'text-font': bold, 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#0a0f12' } },
      { id: 'items-name', type: 'symbol', source: 'items', minzoom: 12.8, layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 12.5, 'text-offset': [0, 1.35], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': COLORS.paper, ...halo } },
      { id: 'cities', type: 'circle', source: 'cities', maxzoom: 11.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, ['get', 'size'], 7, ['*', 1.7, ['get', 'size']]], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#0a0f12', 'circle-stroke-width': 1.5, 'circle-opacity': ['get', 'alpha'] } },
      { id: 'cities-name', type: 'symbol', source: 'cities', maxzoom: 11.5, layout: { 'text-field': ['format', ['get', 'name'], { 'text-font': ['literal', bold] }, ['case', ['!=', ['get', 'sub'], ''], ['concat', '\n', ['get', 'sub']], ''], { 'font-scale': 0.88 }], 'text-font': font, 'text-size': 13, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 0.8, 'text-justify': 'auto', 'symbol-sort-key': ['get', 'order'] }, paint: { 'text-color': COLORS.paper, ...halo, 'text-halo-width': 1.7 } },
      { id: 'focus', type: 'circle', source: 'focus', paint: { 'circle-radius': 18, 'circle-color': 'transparent', 'circle-stroke-color': COLORS.sun, 'circle-stroke-width': 2 } },
    ],
  }
}
