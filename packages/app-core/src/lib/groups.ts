/**
 * Take one analysis-result group (a community, a cycle, an ego net) out of
 * the result list so it can be saved as a real group. Out-of-range indexes
 * return null; the input list is never mutated.
 */
export function splitAlgoGroup<T>(groups: readonly T[], index: number): { saved: T; rest: T[] } | null {
  if (!Number.isInteger(index) || index < 0 || index >= groups.length) return null;
  return { saved: groups[index], rest: [...groups.slice(0, index), ...groups.slice(index + 1)] };
}
