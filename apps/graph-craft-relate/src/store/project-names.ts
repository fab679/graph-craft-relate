/**
 * Pure project-naming helpers (zero dependencies): kind detection,
 * label sanitizers, unique-name allocation. Node-runnable for tests.
 */
import type { ProjectKind } from "@graph-craft/core";

export const kindOf = (target: string): ProjectKind => {
  if (target === ":memory:") return "memory";
  if (target.startsWith("opfs:")) return "opfs";
  if (/^https?:\/\//i.test(target) || target.startsWith("/relate")) return "endpoint";
  return target.toLowerCase().endsWith(".rl") ? "bundle" : "path";
};

/** OPFS-safe name (1–64 chars of [A-Za-z0-9_-]). */
export const safeName = (label: string): string =>
  label.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "graph";

/** Filesystem-safe directory/file stem (no separators, no dots-only). */
export const dirSafe = (label: string): string =>
  label.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "graph";

/** First `base`, `base-2`, … not in `taken`. */
export function uniqueName(taken: Set<string>, base: string): string {
  let name = base, i = 2;
  while (taken.has(name)) name = `${base}-${i++}`;
  return name;
}
