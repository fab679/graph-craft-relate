import type { NodeInput } from "./types";

/** Engine-internal runtime model: resolved nodes/edges, overlays, focus. */

export interface N extends NodeInput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  r: number;
  deg: number;
  fixed: boolean;
  pinned: boolean;
  isNew?: boolean;
  /** resolved style: node override > node input > type style > palette */
  fc: string;
  frgb: [number, number, number];
  /** current colour (algorithm overlay wins) */
  cc: string;
  crgb: [number, number, number];
  fi?: string;
  fm?: string;
  fcap?: string;
  nc?: number;
  nl?: string;
}
export interface E {
  id: string;
  s: number;
  t: number;
  label?: string;
  props?: Record<string, string>;
  fc: string;
  frgb: [number, number, number];
  /** perpendicular offset (world) for parallel edges, relative to s -> t */
  curve: number;
}
export interface ROverlay {
  nodeColor: Map<number, string>;
  nodeScale: Map<number, number>;
  paths: { nodes: number[]; edges: number[] }[];
  lvl: Int16Array | null;
  lvlMax: number;
  source: number;
  t0: number;
  geoCircles: { lat: number; lon: number; km: number }[];
}
export interface Focus {
  set: Set<number> | null;
  hide: Set<number> | null;
  fid: number;
}
export const WAVE_STEP = 380;
const ALT_PATHS = ["#7c3aed", "#0284c7", "#d97706", "#059669", "#db2777", "#4f46e5"];
export const pathColor = (th: { path: string }, i: number) => (i === 0 ? th.path : ALT_PATHS[(i - 1) % ALT_PATHS.length]);
export const WORKER_MIN = 2500;
