/** Map-layout helpers: lat/lng properties + Web-Mercator projection. */

const lower = (o: Record<string, string> | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
const inRange = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85.05 && Math.abs(lng) <= 180;
/** Dgraph geo predicates arrive as GeoJSON points: {"type":"Point","coordinates":[lng,lat]} */
function geoJsonPoint(v: string): [number, number] | null {
  const t = v.trim();
  if (!t.startsWith("{")) return null;
  try {
    const o = JSON.parse(t) as { type?: unknown; coordinates?: unknown };
    if (typeof o !== "object" || o === null) return null;
    if (typeof o.type !== "string" || o.type.toLowerCase() !== "point") return null;
    const c = o.coordinates;
    if (!Array.isArray(c) || c.length < 2) return null;
    const lng = Number(c[0]), lat = Number(c[1]);
    return inRange(lat, lng) ? [lat, lng] : null;
  } catch {
    return null;
  }
}
/** latitude / longitude from node properties, if present */
export function latLng(props?: Record<string, string>): [number, number] | null {
  const p = lower(props);
  const lat = parseFloat(p.lat ?? p.latitude);
  const lng = parseFloat(p.lng ?? p.lon ?? p.long ?? p.longitude);
  if (inRange(lat, lng)) return [lat, lng];
  for (const v of Object.values(props ?? {})) {
    const ll = geoJsonPoint(v);
    if (ll) return ll;
  }
  return null;
}
export const merc = (lat: number, lng: number): [number, number] => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [(lng + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};
