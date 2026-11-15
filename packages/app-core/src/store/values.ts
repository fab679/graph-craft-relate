/** Backend-neutral value helpers (ids, property parsing, display). */

export const edgeKeyOf = (source: string, target: string, pred: string) => `${source}|${pred}|${target}`;

/** Infer a scalar type from sample values (GeoJSON object -> geo, ISO datetime -> datetime). */
export function inferValueType(values: unknown[]): "string" | "int" | "float" | "bool" | "datetime" | "geo" {
  const v = values.find((x) => x !== null && x !== undefined && x !== "");
  if (typeof v === "boolean") return "bool";
  if (typeof v === "number") return Number.isInteger(v) ? "int" : "float";
  if (typeof v === "object" && v !== null && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (typeof o.type === "string" && o.type.toLowerCase() === "point" && Array.isArray(o.coordinates)) return "geo";
    return "string";
  }
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?/.test(v.trim())) return "datetime";
  return "string";
}

/** Type/predicate name shape (safe subset). */
export const validSchemaName = (s: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);

/** Typed property value from a text field (JSON, int, float, bool, else string). */
export const parseValue = (s: string): unknown => {
  const t = s.trim();
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      return JSON.parse(t);
    } catch {
      /* fall through to string */
    }
  }
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d*\.\d+$/.test(t)) return parseFloat(t);
  if (t === "true") return true;
  if (t === "false") return false;
  return s;
};

export type TypedValue = { ok: true; value: unknown } | { ok: false; error: string };

const typedErr = (text: string, type: string): TypedValue => ({ ok: false, error: `"${text.trim()}" is not a valid ${type}` });

/** Key-type-value entry: coerce display text to a declared scalar type.
 * Empty/unknown type falls back to inference (parseValue). geo accepts a
 * "lat,lon" pair (stored as a GeoJSON Point) or a GeoJSON Point string. */
export function parseTypedValue(text: string, type: string): TypedValue {
  const t = text.trim();
  switch (type) {
    case "":
    case "auto":
      return { ok: true, value: parseValue(text) };
    case "string":
      return { ok: true, value: t };
    case "int":
      if (!/^[+-]?\d+$/.test(t)) return typedErr(text, type);
      { const n = Number(t); if (!Number.isSafeInteger(n)) return typedErr(text, type); return { ok: true, value: n }; }
    case "float": {
      if (t === "") return typedErr(text, type);
      const n = Number(t);
      if (!Number.isFinite(n)) return typedErr(text, type);
      return { ok: true, value: n };
    }
    case "bool": {
      const l = t.toLowerCase();
      if (["true", "1", "yes", "y"].includes(l)) return { ok: true, value: true };
      if (["false", "0", "no", "n"].includes(l)) return { ok: true, value: false };
      return typedErr(text, type);
    }
    case "datetime": {
      const ms = Date.parse(t);
      if (Number.isNaN(ms)) return typedErr(text, type);
      return { ok: true, value: new Date(ms).toISOString() };
    }
    case "geo": {
      try {
        const o = JSON.parse(t) as { type?: unknown; coordinates?: unknown };
        if (typeof o?.type === "string" && o.type.toLowerCase() === "point" && Array.isArray(o.coordinates)) {
          return { ok: true, value: t };
        }
      } catch {
        /* fall through to lat,lon */
      }
      const pair = t.split(",").map((x) => Number(x.trim()));
      if (pair.length === 2 && pair.every((n) => Number.isFinite(n)) && Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180) {
        return { ok: true, value: JSON.stringify({ type: "Point", coordinates: [pair[1], pair[0]] }) };
      }
      return typedErr(text, type);
    }
    default:
      return { ok: true, value: parseValue(text) };
  }
}

/** Printable property value; objects (e.g. GeoJSON) survive as JSON text. */
export const strVal = (val: unknown): string =>
  [val].flat().map((x) => (x !== null && typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ");
