/** Pure geo math for spatial analysis (shared by the worker and local fallback). */

const RAD = Math.PI / 180;
const EARTH_KM = 6371.0088;

/** Great-circle distance in kilometres. */
export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = (bLat - aLat) * RAD;
  const dLon = (bLon - aLon) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Ids within `km` of `center` (inclusive), in input order. Nodes without
 * coordinates never match; a non-empty `kinds` keeps only those node types. */
export function radiusSearch(p: {
  ids: string[];
  coords: Record<string, [number, number] | undefined>;
  types: Record<string, string | undefined>;
  center: [number, number];
  km: number;
  kinds: string[];
}): string[] {
  if (!(p.km > 0)) return [];
  const keepKinds = new Set(p.kinds);
  const out: string[] = [];
  for (const id of p.ids) {
    const c = p.coords[id];
    if (!c) continue;
    if (keepKinds.size && !keepKinds.has(p.types[id] ?? "")) continue;
    if (haversineKm(p.center[0], p.center[1], c[0], c[1]) <= p.km) out.push(id);
  }
  return out;
}
