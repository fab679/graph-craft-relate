/** Async assets: map tiles, node images, icon paths. Split from engine.ts; behaviour unchanged. */
import type { EngineState } from "./state";
import type { Theme } from "../model/types";
import { ICONS } from "../style/theme";
import { invalidate } from "./render";

type TileUrl = (z: number, x: number, y: number) => string;
type TileLayer = "base" | "labels";
const TILE_SOURCES: Record<Theme, { base: TileUrl; labels?: TileUrl }> = {
  light: { base: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png` },
  // Esri's keyless dark-grey canvas (REST order is z/y/x). A native dark layer:
  // the old invert() filter crushed OSM tiles to near-black, and CARTO's
  // dark_all needs an API key since August 2026. The base alone is deliberately
  // sparse, so the transparent Reference layer adds the labels/roads that make
  // OSM legible in light mode.
  dark: {
    base: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
    labels: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`,
  },
};

export function getTile(st: EngineState, z: number, x: number, y: number, theme: Theme, layer: TileLayer = "base"): HTMLImageElement | null {
    const src = layer === "labels" ? TILE_SOURCES[theme].labels : TILE_SOURCES[theme].base;
    if (!src) return null;
    const key = `${theme}:${layer}:${z}/${x}/${y}`;
    const hit = st.tiles.get(key);
    if (hit !== undefined) return hit && hit.complete && hit.naturalWidth ? hit : null;
    if (st.tilesLoading >= 24) return null;
    const img = new Image();
    img.crossOrigin = "anonymous";
    st.tilesLoading++;
    st.tiles.set(key, img);
    let settled = false;
    const timer = setTimeout(() => done(), 12000); // hung tiles must not wedge the queue
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      st.tilesLoading--;
    };
    img.onload = () => {
      done();
      invalidate(st);
    };
    img.onerror = () => {
      done();
      st.tiles.set(key, null);
    };
    img.src = src(z, x, y);
    return null;
  }

export function drawTiles(st: EngineState, ctx: CanvasRenderingContext2D) {
    const g = st.geo!;
    const { x: vx, y: vy, k } = st.view;
    const z = Math.max(0, Math.min(19, Math.round(Math.log2((k * g.scale) / 256))));
    const n = 2 ** z;
    const toU = (wx: number) => wx / g.scale + g.cu;
    const toV = (wy: number) => wy / g.scale + g.cv;
    const tx0 = Math.floor(toU(-vx / k) * n), tx1 = Math.floor(toU((st.w - vx) / k) * n);
    const ty0 = Math.floor(toV(-vy / k) * n), ty1 = Math.floor(toV((st.h - vy) / k) * n);
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 80) return;
    ctx.save();
    const size = (g.scale / n) * k;
    const layer = (name: TileLayer, alpha: number) => {
      ctx.globalAlpha = alpha;
      for (let ty = ty0; ty <= ty1; ty++) {
        if (ty < 0 || ty >= n) continue;
        for (let tx = tx0; tx <= tx1; tx++) {
          const img = getTile(st, z, ((tx % n) + n) % n, ty, st.theme, name);
          if (!img) continue;
          ctx.drawImage(img, (tx / n - g.cu) * g.scale * k + vx, (ty / n - g.cv) * g.scale * k + vy, size + 0.6, size + 0.6);
        }
      }
    };
    // The dark base is already low-contrast; draw it at full opacity so its
    // roads/coastlines survive, and let the Reference layer carry the labels.
    layer("base", st.theme === "dark" ? 1 : 0.85);
    if (TILE_SOURCES[st.theme].labels) layer("labels", 0.95);
    ctx.restore();
  }

  /* ---------------------------------------------------- icons and photos */

export function getImage(st: EngineState, url: string): HTMLImageElement | null {
    const hit = st.imgCache.get(url);
    if (hit !== undefined) return hit && hit.complete && hit.naturalWidth ? hit : null;
    if (st.imgLoading >= 24) return null;
    let host = "";
    try {
      host = new URL(url, "http://localhost").hostname;
    } catch {
      /* unparseable: try CORS once */
    }
    const load = (cors: boolean) => {
      const img = new Image();
      if (cors) img.crossOrigin = "anonymous"; // keeps the canvas exportable when the host allows it
      img.decoding = "async";
      st.imgLoading++;
      st.imgCache.set(url, img);
      let settled = false;
      const timer = setTimeout(() => done(false), 12000); // hung hosts must not wedge the queue
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        st.imgLoading--;
        if (!ok) {
          if (cors) {
            if (host) st.imgNoCors.add(host);
            if (!st.imgTried.has(url)) {
              st.imgTried.add(url); // retry without CORS: shows fine, but PNG export will be blocked
              load(false);
              return;
            }
          }
          st.imgCache.set(url, null);
        }
        invalidate(st);
      };
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = url;
    };
    load(!host || !st.imgNoCors.has(host));
    return null;
  }

export function iconPath(st: EngineState, name: string): Path2D | null {
    const hit = st.iconCache.get(name);
    if (hit) return hit;
    const d = ICONS[name];
    if (!d) return null;
    const p = new Path2D(d);
    st.iconCache.set(name, p);
    return p;
  }
