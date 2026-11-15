/**
 * Legend policy: a pill shows when its type has nodes in the canvas. Hidden
 * types stay visible even at zero count — the pill is the unhide affordance.
 * Database-only types never appear; loading more is the search bar's job.
 */
export function legendPillVisible(inCanvas: number, hidden: boolean): boolean {
  return inCanvas > 0 || hidden;
}
