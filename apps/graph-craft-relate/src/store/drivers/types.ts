/** Driver contract: one Cypher statement in, column-keyed rows out. */
export interface CypherResult {
  columns: string[];
  columnTypes: string[];
  rows: Record<string, unknown>[];
  stats: Record<string, number>;
}

export interface CypherRunner {
  readonly label: string;
  run(statement: string, params?: Record<string, unknown>): Promise<CypherResult>;
  /** Multi-statement script (seed, migrations). Sequential, stops at first error. */
  runScript?(script: string): Promise<void>;
  close?(): void | Promise<void>;
}

const EMPTY: CypherResult = { columns: [], columnTypes: [], rows: [], stats: {} };

/**
 * Parse a relate wire envelope (WASM / embedded surfaces):
 * { columns, columnTypes, rows, stats, error }.
 */
export function parseEnvelope(input: string | Record<string, any>): CypherResult {
  const j = typeof input === "string" ? JSON.parse(input) : input;
  if (j && typeof j === "object" && "data" in j) return parseHttpBody(j);
  if (j?.error != null) throw new Error(String(j.error));
  if (!j || !Array.isArray(j.columns)) return EMPTY;
  return {
    columns: j.columns,
    columnTypes: Array.isArray(j.columnTypes) ? j.columnTypes : [],
    rows: Array.isArray(j.rows) ? j.rows : [],
    stats: j.stats && typeof j.stats === "object" ? j.stats : {},
  };
}

/**
 * Parse an HTTP Query API v2 body:
 * { data: { fields, values }, counters?, errors? }.
 */
export function parseHttpBody(j: Record<string, any>): CypherResult {
  if (!j || typeof j !== "object") throw new Error("Unexpected response from relate");
  if (Array.isArray(j.errors) && j.errors.length) {
    throw new Error(String(j.errors[0]?.message ?? j.errors[0] ?? "Query failed"));
  }
  const fields: string[] = j.data?.fields ?? [];
  const values: unknown[][] = j.data?.values ?? [];
  return {
    columns: fields,
    columnTypes: [],
    rows: values.map((row) => Object.fromEntries(fields.map((f, i) => [f, row[i]]))),
    stats: j.counters && typeof j.counters === "object" ? j.counters : {},
  };
}

/**
 * Parse `relate query --json` stdout: `{ data: [...] }` on success,
 * `{ error: { message } }` on failure (exit code is also nonzero).
 */
export function parseCliJson(stdout: string): CypherResult {
  const j = JSON.parse(stdout) as { data?: unknown; error?: { message?: unknown } };
  if (j && typeof j === "object" && "error" in j && j.error != null) {
    const m = (j.error as { message?: unknown }).message;
    throw new Error(typeof m === "string" && m ? m.split("\n")[0] : "Query failed");
  }
  const rows = Array.isArray(j?.data) ? (j.data as Record<string, unknown>[]) : [];
  return {
    columns: rows.length ? Object.keys(rows[0]) : [],
    columnTypes: [],
    rows,
    stats: {},
  };
}

/** Split a script into statements (quotes, backticks and comments aware). */
export function splitScript(script: string): string[] {
  const out: string[] = [];
  let cur = "", quote: string | null = null, lineComment = false, blockComment = false;
  for (let i = 0; i < script.length; i++) {
    const c = script[i], n = script[i + 1];
    if (lineComment) {
      if (c === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (c === "*" && n === "/") { blockComment = false; i++; }
      continue;
    }
    if (quote) {
      cur += c;
      if (c === "\\") { cur += n ?? ""; i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "/" && n === "/") { lineComment = true; i++; continue; }
    if (c === "/" && n === "*") { blockComment = true; i++; continue; }
    if (c === "'" || c === '"' || c === "`") { quote = c; cur += c; continue; }
    if (c === ";") { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
