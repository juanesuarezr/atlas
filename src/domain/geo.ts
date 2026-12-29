export type LngLat = [number, number]
type Point = { lat: number; lon: number }
const R = 6371.0088
const rad = Math.PI / 180

export function distanceKm(a: Point, b: Point): number {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Points along the great circle. Longitudes are unwrapped so consecutive points never jump across the antimeridian. */
export function greatCircle(a: Point, b: Point, steps = 96): LngLat[] {
  const v = (p: Point) => [Math.cos(p.lat * rad) * Math.cos(p.lon * rad), Math.cos(p.lat * rad) * Math.sin(p.lon * rad), Math.sin(p.lat * rad)]
  const A = v(a), B = v(b)
  const w = distanceKm(a, b) / R
  if (w < 1e-6) return [[a.lon, a.lat], [b.lon, b.lat]]
  const out: LngLat[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = Math.sin((1 - t) * w) / Math.sin(w), q = Math.sin(t * w) / Math.sin(w)
    const [x, y, z] = [0, 1, 2].map((k) => p * A[k] + q * B[k])
    let lon = Math.atan2(y, x) / rad
    const prev = out.at(-1)?.[0]
    if (prev !== undefined) lon += Math.round((prev - lon) / 360) * 360
    out.push([lon, Math.atan2(z, Math.hypot(x, y)) / rad])
  }
  return out
}

/** Smallest [west, south, east, north] around the points. East may exceed 180 when crossing the antimeridian is shorter. */
export function bounds(points: LngLat[]): [number, number, number, number] {
  const lats = points.map((p) => p[1])
  const lons = points.map((p) => (((p[0] + 180) % 360) + 360) % 360 - 180).sort((x, y) => x - y)
  let gap = lons[0] + 360 - lons.at(-1)!, start = 0
  for (let i = 1; i < lons.length; i++) if (lons[i] - lons[i - 1] > gap) { gap = lons[i] - lons[i - 1]; start = i }
  const west = lons[start]
  return [west, Math.min(...lats), west + 360 - gap, Math.max(...lats)]
}

/** Point at fraction t (by length) along a path. */
export function along(path: LngLat[], t: number): LngLat {
  const d = path.slice(1).map((p, i) => distanceKm({ lon: path[i][0], lat: path[i][1] }, { lon: p[0], lat: p[1] }))
  let left = Math.max(0, Math.min(1, t)) * d.reduce((s, x) => s + x, 0)
  for (let i = 0; i < d.length; i++) {
    if (left <= d[i] && d[i] > 0) { const f = left / d[i]; return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f] }
    left -= d[i]
  }
  return path.at(-1)!
}

/** Sub-solar point, for day and night on the globe (accurate to about a degree). */
export function subsolar(date: Date): Point {
  const days = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5
  const g = (357.529 + 0.98560028 * days) * rad, L = 280.459 + 0.98564736 * days
  const ecl = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = 23.439 * rad
  const ra = Math.atan2(Math.cos(eps) * Math.sin(ecl), Math.cos(ecl)) / rad
  const gmst = 280.46061837 + 360.98564736629 * days
  return { lat: Math.asin(Math.sin(eps) * Math.sin(ecl)) / rad, lon: ((((ra - gmst + 180) % 360) + 360) % 360) - 180 }
}

/** Sunrise, sunset (UTC) and daylight minutes. Null times mean polar day or night. */
export function sun(date: string, p: Point): { rise: Date | null; set: Date | null; daylight: number } {
  const noon = new Date(Date.parse(date + 'T12:00:00Z') - (p.lon / 15) * 36e5)
  const s = subsolar(noon)
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(p.lat * rad) * Math.sin(s.lat * rad)) / (Math.cos(p.lat * rad) * Math.cos(s.lat * rad))
  if (Math.abs(cosH) > 1) return { rise: null, set: null, daylight: cosH < 0 ? 1440 : 0 }
  const half = (Math.acos(cosH) / rad) * 4 * 6e4
  const transit = noon.getTime() + (((p.lon - s.lon + 540) % 360) - 180) * -4 * 6e4
  return { rise: new Date(transit - half), set: new Date(transit + half), daylight: Math.round((half * 2) / 6e4) }
}

/** Whether a point is inside a polygon, holes included. Good for areas of a city, not for ones that cross the 180th meridian. */
export function inside([x, y]: LngLat, g: GeoJSON.Geometry): boolean {
  const rings = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
  return rings.some((poly) => poly.reduce((odd, ring) => ring.reduce((o, [ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !o : o }, odd), false))
}
