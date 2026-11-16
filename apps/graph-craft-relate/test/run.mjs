#!/usr/bin/env node
/**
 * Focused regression tests (no framework; node:assert + esbuild bundle).
 * - Created projects start EMPTY (noseed flag, registered, targeted).
 * - Legacy localStorage registry migrates into the system DB once.
 * - Auth: password hashing, account create/login/logout, token expiry.
 * - CLI JSON envelope parsing for the system-DB runner.
 * Run: npm test (needs devDependencies installed).
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = (rel) => pathToFileURL(path.join(here, "../../../packages", rel)).href;

// --- Shell stubs (must exist before the bundle evaluates) ---
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};
globalThis.Worker = class {
  onmessage = null;
  onerror = null;
  postMessage(msg) {
    setTimeout(() => this.onmessage?.({ data: { id: msg.id, ok: true, text: '{"columns":[],"rows":[],"stats":{}}' } }), 0);
  }
  terminate() {}
};
globalThis.location = { reload() {}, pathname: "/", search: "", hash: "" };
globalThis.history = { replaceState() {} };
const dispatched = [];
globalThis.window = { dispatchEvent(e) { dispatched.push(e); return true; } };

// --- Bundle the real sources (extensionless ESM needs a bundler) ---
import { rmSync } from "node:fs";
const bundleFile = path.join(here, ".bundle.mjs");
esbuild.buildSync({
  entryPoints: [path.join(here, "entry.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  outfile: bundleFile,
});
const {
  RelateProjectStore, createStorage, Session,
  hashPassword, randomToken, sha256hex, verifyPassword, parseCliJson, redactPaths, shortTarget, legendPillVisible, parseExportedScenes, parse, compilePattern,
} = await import(pathToFileURL(bundleFile).href);
rmSync(bundleFile);

// --- In-memory SystemDb stand-in (same method shapes, no runner) ---
function fakeSystem() {
  const sys = { users: new Map(), sessions: new Map(), tokens: [], projects: new Map(), flags: new Set(), meta: new Map() };
  return {
    _sys: sys,
    async hasUsers() { return sys.users.size > 0; },
    async findUser(name) { return sys.users.get(name) ?? null; },
    async createUser(name, salt, hash) { sys.users.set(name, { name, salt, hash, createdAt: new Date().toISOString() }); },
    async createSession(id, user, expiresAt) { sys.sessions.set(id, { id, user, expiresAt }); },
    async findSession(id) { return sys.sessions.get(id) ?? null; },
    async deleteSession(id) { sys.sessions.delete(id); },
    async storeToken(t) { sys.tokens.push({ ...t }); },
    async validTokenFor(user, now) {
      return sys.tokens.filter((t) => t.user === user && t.expiresAt > now)
        .sort((a, b) => (a.expiresAt < b.expiresAt ? 1 : -1))[0] ?? null;
    },
    async deleteTokensFor(user) { sys.tokens = sys.tokens.filter((t) => t.user !== user); },
    async pruneExpired(now) {
      for (const [id, s] of sys.sessions) if (s.expiresAt <= now) sys.sessions.delete(id);
      sys.tokens = sys.tokens.filter((t) => t.expiresAt > now);
    },
    async listProjects() { return [...sys.projects.values()]; },
    async upsertProject(e) { sys.projects.set(e.id, { ...e }); },
    async removeProject(id) {
      sys.projects.delete(id);
      for (const k of [...sys.flags]) if (k.startsWith(`${id}\0`)) sys.flags.delete(k);
    },
    async setFlag(target, key) { sys.flags.add(`${target}\0${key}`); },
    async hasFlag(target, key) { return sys.flags.has(`${target}\0${key}`); },
    async clearFlags(target) { for (const k of [...sys.flags]) if (k.startsWith(`${target}\0`)) sys.flags.delete(k); },
    async getMeta(key) { return sys.meta.get(key) ?? null; },
    async setMeta(key, value) { sys.meta.set(key, value); },
  };
}

// --- Project create/remove/open against the fake system ---
const storage = createStorage("gcr");
const system = fakeSystem();
const projects = new RelateProjectStore(storage, system);
await projects.init();

const ref = await projects.create({ label: "Field Notes" });
assert.equal(ref.id, "opfs:FieldNotes");
assert.equal(ref.kind, "opfs");
assert.equal(localStorage.getItem("relate-target"), "opfs:FieldNotes");
assert.equal(await system.hasFlag("opfs:FieldNotes", "noseed"), true);
assert.ok((await projects.list()).some((e) => e.id === "opfs:FieldNotes" && e.label === "Field Notes"));
console.log("PASS: create registers, targets, and marks noseed (never seeds)");

const fallback = await projects.create({ label: "!!!" });
assert.equal(fallback.id, "opfs:graph");
console.log("PASS: blank-safe names fall back to graph");

const dup = await projects.create({ label: "Field Notes" });
assert.equal(dup.id, "opfs:FieldNotes-2");
console.log("PASS: duplicate labels get -2 suffixes");

storage.scope("opfs:FieldNotes").save("scenes", [{ name: "s" }]);
await projects.remove("opfs:FieldNotes");
assert.equal((await projects.list()).some((e) => e.id === "opfs:FieldNotes"), false);
assert.equal(await system.hasFlag("opfs:FieldNotes", "noseed"), false);
assert.deepEqual(storage.scope("opfs:FieldNotes").keys(), []);
console.log("PASS: remove unregisters, clears scope + flags");

// Deleting the open project is allowed now: the store switches away first.
const switcher = await projects.create({ label: "Switch Target" });
assert.equal(projects.currentId(), switcher.id);
await projects.remove(switcher.id);
assert.notEqual(projects.currentId(), switcher.id);
assert.equal((await projects.list()).some((e) => e.id === switcher.id), false);
console.log("PASS: removing the open project switches away and removes it");

await projects.open("opfs:FieldNotes-2");
assert.equal(dispatched.length > 0, true);
assert.equal(dispatched[dispatched.length - 1].type, "graph-craft:project-changed");
assert.equal(dispatched[dispatched.length - 1].detail.id, "opfs:FieldNotes-2");
assert.equal(projects.currentId(), "opfs:FieldNotes-2");
console.log("PASS: open retargets and notifies (no reload)");
console.log("ALL PROJECT-CREATE TESTS PASSED");

// --- Legacy migration: localStorage registry -> system, once ---
{
  store.clear();
  const s2 = createStorage("gcr");
  s2.save("projects", [{ id: "opfs:legacy", kind: "opfs", label: "Legacy", detail: "opfs:legacy", updatedAt: 1 }]);
  s2.saveRaw("noseed:opfs:legacy", "1");
  const sys2 = fakeSystem();
  const p2 = new RelateProjectStore(s2, sys2);
  await p2.init();
  assert.ok((await p2.list()).some((e) => e.id === "opfs:legacy" && e.label === "Legacy"));
  assert.equal(await sys2.hasFlag("opfs:legacy", "noseed"), true);
  assert.equal(localStorage.getItem("gcr-projects"), null);
  assert.equal(localStorage.getItem("gcr-noseed:opfs:legacy"), null);
  await sys2.removeProject("opfs:legacy");
  await p2.init();
  assert.equal((await p2.list()).filter((e) => e.id === "opfs:legacy").length, 0);
  console.log("PASS: legacy registry migrates once and never resurrects");
  console.log("ALL MIGRATION TESTS PASSED");
}

// --- Auth: crypto + session flows (bundled with the store) ---
{
  const { salt, hash } = await hashPassword("s3cret-password");
  assert.equal(await verifyPassword("s3cret-password", salt, hash), true);
  assert.equal(await verifyPassword("wrong", salt, hash), false);
  assert.equal(await verifyPassword("s3cret-password", salt, hash.slice(0, -2) + "xx"), false);
  const t1 = randomToken(), t2 = randomToken();
  assert.match(t1, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(t1, t2);
  assert.equal(await sha256hex("abc"), await sha256hex("abc"));
  console.log("PASS: password hashing, token format, digests");
}
{
  const sys3 = fakeSystem();
  let pointer = null;
  const session = new Session(sys3, { get: () => pointer, set: (v) => { pointer = v; } });
  assert.equal(await session.boot(), null);
  await assert.rejects(() => session.createAccount("x", "short"), /8 characters/);
  await assert.rejects(() => session.createAccount("bad name!", "long-enough-password"), /letters/);
  const created = await session.createAccount("Ada", "long-enough-password");
  assert.equal(created.user, "Ada");
  assert.ok(created.agentToken.startsWith("gc_"));
  assert.ok(Date.parse(created.agentExpiresAt) > Date.now() + 29 * 86400000);
  await assert.rejects(() => session.createAccount("Ada", "another-long-password"), /taken/);
  await assert.rejects(() => session.login("Ada", "wrong-password"), /Wrong name/);
  await session.logout();
  assert.equal(session.current(), null);
  assert.equal(pointer, null);
  const back = await session.login("Ada", "long-enough-password");
  assert.equal(back.user, "Ada");
  assert.notEqual(back.agentToken, created.agentToken);
  const reboot = new Session(sys3, { get: () => pointer, set: (v) => { pointer = v; } });
  const restored = await reboot.boot();
  assert.equal(restored?.user, "Ada");
  assert.equal(restored?.agentToken, back.agentToken);
  console.log("PASS: account create/login/logout, token rotation, session restore");
  console.log("ALL AUTH TESTS PASSED");
}

// --- CLI envelope parser (system runner shape) ---
{
  const ok = parseCliJson('{"data":[{"a":1},{"a":2}]}');
  assert.deepEqual(ok.columns, ["a"]);
  assert.equal(ok.rows.length, 2);
  assert.deepEqual(parseCliJson('{"data":[]}').rows, []);
  assert.throws(() => parseCliJson('{"error":{"message":"syntax error: bad"}}'), /syntax error/);
  console.log("PASS: CLI JSON envelope parsing");
  console.log("ALL CLI PARSER TESTS PASSED");
}

// --- Pure file helpers (direct import: zero runtime dependencies) ---
const files = await import(pkg("app-core/src/files/files.ts"));
{
  const rows = [
    { name: "b.rl", path: "/d/b.rl", kind: "file" },
    { name: "graph", path: "/d/graph", kind: "dir" },
    { name: "a.csv", path: "/d/a.csv", kind: "file" },
    { name: "files", path: "/d/files", kind: "dir" },
  ];
  assert.deepEqual(files.sortEntries(rows).map((r) => r.name), ["files", "graph", "a.csv", "b.rl"]);
  console.log("PASS: file entries sort dirs-first, alpha");
}
{
  assert.deepEqual(files.crumbs("/d/proj"), [
    { label: "/", path: "/" },
    { label: "d", path: "/d" },
    { label: "proj", path: "/d/proj" },
  ]);
  assert.deepEqual(files.crumbs("C:\\d\\proj"), [
    { label: "C:/", path: "C:/" },
    { label: "d", path: "C:/d" },
    { label: "proj", path: "C:/d/proj" },
  ]);
  assert.deepEqual(files.crumbs("/"), [{ label: "/", path: "/" }]);
  console.log("PASS: breadcrumbs build cumulative POSIX + Windows paths");
}
{
  assert.equal(files.isBundle("g.rl"), true);
  assert.equal(files.isBundle("g.RL"), true);
  assert.equal(files.isBundle("g.csv"), false);
  assert.equal(files.isPerspective("v.perspective.json"), true);
  assert.equal(files.isPerspective("v.graphcraftrelate"), true);
  assert.equal(files.isPerspective("v.json"), false);
  console.log("PASS: bundle/perspective matchers");
}
console.log("ALL FILE-HELPER TESTS PASSED");

// --- Path redaction for UI-facing messages (via the public core export) ---
{
  assert.equal(
    redactPaths("Cannot reach Relate: Could not start relate for /home/picard/.local/share/ai.graphcraft.relate/projects/default: Scoped command refused"),
    "Cannot reach Relate: Could not start relate for … Scoped command refused",
  );
  assert.equal(redactPaths("open C:\\Users\\picard\\graph: access denied"), "open … access denied");
  assert.equal(redactPaths("wrote ~/graph/backup.rl"), "wrote …");
  assert.equal(redactPaths("Connected · 5 categories"), "Connected · 5 categories");
  assert.equal(redactPaths("opfs:graph · 41 nodes"), "opfs:graph · 41 nodes");
  console.log("PASS: absolute paths redacted, store targets untouched");
}
console.log("ALL REDACT TESTS PASSED");

// --- Ledger Target cell: friendly location, never a raw path ---
{
  assert.equal(shortTarget("/home/picard/.local/share/ai.graphcraft.relate/projects/default", "path"), "default");
  assert.equal(shortTarget("/home/picard/.local/share/ai.graphcraft.relate/projects/default/", "path"), "default");
  assert.equal(shortTarget("C:\\Graphs\\movies", "path"), "movies");
  assert.equal(shortTarget("/data/movies.rl", "bundle"), "movies.rl");
  assert.equal(shortTarget("C:/", "path"), "C:/");
  assert.equal(shortTarget("opfs:graph", "opfs"), "opfs:graph");
  assert.equal(shortTarget("https://db.internal:8529", "endpoint"), "https://db.internal:8529");
  assert.equal(shortTarget("", "path"), "");
  console.log("PASS: fs targets shorten to basename, urls/ids untouched");
}
console.log("ALL TARGET TESTS PASSED");

// --- Legend pills: in-canvas types (+ hidden ones as the unhide UI) ---
{
  assert.equal(legendPillVisible(5, false), true);
  assert.equal(legendPillVisible(0, false), false);
  assert.equal(legendPillVisible(3, true), true);
  assert.equal(legendPillVisible(0, true), true);
  console.log("PASS: legend pills show for in-canvas or hidden types only");
}
console.log("ALL LEGEND TESTS PASSED");

// --- Stable-incremental color assignment (direct import: pure, zero deps) ---
const theme = await import(pkg("graph-canvas/src/style/theme.ts"));
{
  const { assignColorSlots, slotColor, resolveAutoColors, hslToHex } = theme;
  // hsl sanity vectors
  assert.equal(hslToHex(0, 100, 50), "#ff0000");
  assert.equal(hslToHex(120, 100, 25), "#008000");
  assert.equal(hslToHex(0, 0, 100), "#ffffff");
  assert.equal(hslToHex(0, 0, 0), "#000000");
  console.log("PASS: hslToHex vectors");
}
{
  const { assignColorSlots } = theme;
  // simultaneous newcomers sort for determinism, regardless of arrival order
  assert.deepEqual(assignColorSlots(["B", "A"], [], {}), { A: 0, B: 1 });
  // assigned slots never shift when the set grows
  assert.deepEqual(assignColorSlots(["B", "C"], [], { B: 0 }), { B: 0, C: 1 });
  // canvas types take low slots before schema-only types
  assert.deepEqual(assignColorSlots(["X"], ["S2", "S1"], {}), { X: 0, S1: 1, S2: 2 });
  // smallest free slot fills gaps; duplicates collapse
  assert.deepEqual(assignColorSlots(["Y", "Y"], [], { X: 5 }), { X: 5, Y: 0 });
  // nothing new: same reference back (no useless renders/writes)
  const prev = { A: 0 };
  assert.equal(assignColorSlots(["A"], ["A"], prev), prev);
  console.log("PASS: assignColorSlots stability, canvas-first, determinism");
}
{
  const { slotColor } = theme;
  // curated bands pass through untouched
  assert.equal(slotColor(0, "light", "node"), "#3b5bdb");
  assert.equal(slotColor(0, "dark", "node"), "#748ffc");
  assert.equal(slotColor(0, "light", "edge"), "#4a5fc0");
  assert.equal(slotColor(7, "dark", "edge"), "#9aa8bb");
  // generated band: valid hex, all distinct across a wide range
  const gen = new Set();
  for (let s = 10; s < 40; s++) {
    const c = slotColor(s, "light", "node");
    assert.match(c, /^#[0-9a-f]{6}$/);
    gen.add(c);
  }
  assert.equal(gen.size, 30);
  console.log("PASS: slotColor curated passthrough + distinct generated band");
}
{
  const { resolveAutoColors } = theme;
  // rotation preserves the curated band, shifts the generated tail
  assert.deepEqual(resolveAutoColors({ A: 9, B: 10 }, 1, "light", "node"), {
    A: theme.slotColor(0, "light", "node"),
    B: theme.slotColor(11, "light", "node"),
  });
  assert.deepEqual(resolveAutoColors(undefined, 3, "dark", "edge"), {});
  console.log("PASS: resolveAutoColors band-preserving rotation");
}
{
  // generated EDGE colors hold the 4.5:1 small-text floor on both themes
  // (independent luminance check, not the implementation's own)
  const lum = (hex) => {
    const f = (i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
  };
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  for (const [t, bg] of [["light", "#f4f5f8"], ["dark", "#0b0e14"]]) {
    for (let s = 8; s < 48; s++) {
      const c = theme.slotColor(s, t, "edge");
      assert.ok(ratio(lum(c), lum(bg)) >= 4.5, `${t} edge slot ${s} (${c}) below 4.5:1`);
    }
  }
  console.log("PASS: generated edge colors hold 4.5:1 on both themes");
}
console.log("ALL COLOR TESTS PASSED");

// --- Single analysis-result group split (direct import: pure, zero deps) ---
const { splitAlgoGroup } = await import(pkg("app-core/src/lib/groups.ts"));
{
  const gs = [
    { id: "a0", name: "Community 1", color: "#111111", nodeIds: ["n1", "n2"] },
    { id: "a1", name: "Community 2", color: "#222222", nodeIds: ["n3"] },
  ];
  const r = splitAlgoGroup(gs, 1);
  assert.deepEqual(r.saved, gs[1]);
  assert.deepEqual(r.rest.map((g) => g.id), ["a0"]);
  assert.equal(gs.length, 2);
  assert.equal(splitAlgoGroup(gs, 5), null);
  assert.equal(splitAlgoGroup(gs, -1), null);
  assert.equal(splitAlgoGroup([], 0), null);
  console.log("PASS: splitAlgoGroup takes one, keeps rest, safe on bad index");
}
console.log("ALL ALGO-GROUP TESTS PASSED");

// --- Geo helpers for spatial analysis (direct import: pure, zero deps) ---
const geo = await import(pkg("app-core/src/lib/geo.ts"));
{
  assert.equal(geo.haversineKm(0, 0, 0, 0), 0);
  assert.ok(Math.abs(geo.haversineKm(0, 0, 0, 1) - 111.195) < 0.01);
  assert.ok(Math.abs(geo.haversineKm(48.8566, 2.3522, 51.5074, -0.1278) - 343.5) < 1);
  console.log("PASS: haversineKm known distances");
}
{
  const coords = { a: [0, 0], b: [0, 1], c: [0, 2] };
  const types = { a: "Person", b: "Person", c: "Place" };
  assert.deepEqual(geo.radiusSearch({ ids: ["a", "b", "c"], coords, types, center: [0, 0], km: 112, kinds: [] }), ["a", "b"]);
  assert.deepEqual(geo.radiusSearch({ ids: ["a", "b", "c"], coords, types, center: [0, 0], km: 111, kinds: [] }), ["a"]);
  assert.deepEqual(geo.radiusSearch({ ids: ["a", "b", "c"], coords, types, center: [0, 0], km: 500, kinds: ["Person"] }), ["a", "b"]);
  assert.deepEqual(geo.radiusSearch({ ids: ["a", "x"], coords, types, center: [0, 0], km: 500, kinds: [] }), ["a"]);
  console.log("PASS: radiusSearch membership, kinds filter, missing coords skipped");
}
console.log("ALL GEO TESTS PASSED");

// --- Typed property values (direct import: pure, zero deps) ---
const values = await import(pkg("app-core/src/store/values.ts"));
{
  const { parseTypedValue } = values;
  assert.deepEqual(parseTypedValue("hello", "string"), { ok: true, value: "hello" });
  assert.deepEqual(parseTypedValue("42", "int"), { ok: true, value: 42 });
  assert.equal(parseTypedValue("4.5", "int").ok, false);
  assert.deepEqual(parseTypedValue("4.5", "float"), { ok: true, value: 4.5 });
  assert.deepEqual(parseTypedValue("yes", "bool"), { ok: true, value: true });
  assert.deepEqual(parseTypedValue("0", "bool"), { ok: true, value: false });
  assert.equal(parseTypedValue("maybe", "bool").ok, false);
  assert.deepEqual(parseTypedValue("2024-05-01", "datetime"), { ok: true, value: "2024-05-01T00:00:00.000Z" });
  assert.equal(parseTypedValue("yesterday", "datetime").ok, false);
  assert.deepEqual(
    parseTypedValue("48.85,2.35", "geo"),
    { ok: true, value: '{"type":"Point","coordinates":[2.35,48.85]}' },
  );
  assert.equal(parseTypedValue("somewhere", "geo").ok, false);
  assert.deepEqual(parseTypedValue("42", ""), { ok: true, value: 42 });
  console.log("PASS: parseTypedValue coerces and rejects per scalar type");
}
console.log("ALL TYPED-VALUE TESTS PASSED");

// --- Pattern search: structural terms + case-insensitive compilation ---
{
  const schema = {
    types: ["Person", "Movie"],
    props: [
      { name: "name", type: "string", indexes: [], reverse: false, index: true },
      { name: "title", type: "string", indexes: [], reverse: false, index: true },
      { name: "acted_in", type: "edge", indexes: [], reverse: false, index: false },
    ],
    edges: [{ src: "Person", pred: "acted_in", dst: "Movie" }],
    fields: { Person: ["name"], Movie: ["title"] },
  };
  const wild = parse("(any)-(any)-(any)", schema);
  assert.ok(wild.length > 0);
  assert.equal(wild[0].slots.length, 3);
  assert.equal(wild[0].hops.length, 2);
  const term = parse("(Keanu Reeves)-(acted_in)-movies", schema);
  assert.equal(term.length, 1);
  assert.deepEqual(term[0].slots[0].filters, [{ text: "Keanu Reeves" }]);
  assert.equal(term[0].slots[1].type, "Movie");
  assert.deepEqual(term[0].hops, [{ pred: "acted_in", dir: "out" }]);
  const q = compilePattern(term[0], (t) => (t === "Movie" ? ["title"] : ["name"]), 100);
  assert.match(q.statement, /toLower\(toString\(n0\.`name`\)\) CONTAINS toLower\(\$f0_0\)/);
  assert.match(q.statement, /\(n1:`Movie`\)/);
  assert.match(q.statement, /\[h0:`acted_in`\]->/);
  console.log("PASS: structural term patterns and case-insensitive search Cypher");
}

// --- Exported scenes.json parsing (tolerant: bad files yield no scenes) ---
{
  assert.deepEqual(parseExportedScenes('{"version":1,"scenes":[{"name":"a"}]}'), [{ name: "a" }]);
  assert.deepEqual(parseExportedScenes('{"version":1}'), []);
  assert.deepEqual(parseExportedScenes('{"scenes":"nope"}'), []);
  assert.deepEqual(parseExportedScenes('not json'), []);
  console.log("PASS: parseExportedScenes valid shape, tolerant failures");
}
console.log("ALL SCENES-FILE TESTS PASSED");

// --- Import model helpers (direct imports: pure, zero deps) ---
const imodel = await import(pkg("app-core/src/import/model.ts"));
const itypes = await import(pkg("app-core/src/import/types.ts"));
{
  assert.equal(imodel.camelProp("customer_id"), "customerId");
  assert.equal(imodel.camelProp("First Name"), "firstName");
  assert.equal(imodel.suggestKeyColumn(["name", "customer_id"]), "customer_id");
  assert.equal(imodel.suggestKeyColumn(["id", "x"]), "id");
  assert.equal(imodel.suggestKeyColumn(["a", "b"]), "");
  assert.deepEqual(
    imodel.autoAttrs([{ name: "customer_id", type: "int" }, { name: "First Name", type: "string" }]),
    [{ column: "customer_id", prop: "customerId", type: "int" }, { column: "First Name", prop: "firstName", type: "string" }],
  );
  console.log("PASS: camelProp, suggestKeyColumn, autoAttrs");
}
{
  const good = {
    entities: [{ id: "e1", sourceId: "s1", label: "Customer", key: "customer_id", columns: ["customer_id", "name"], kind: "file", reason: "", attrs: [{ column: "customer_id", prop: "customerId", type: "int" }, { column: "name", prop: "name", type: "string" }] }],
    rels: [{ id: "r1", type: "ORDERED", from: "e1", to: "e1", via: { sourceId: "s1", fromCol: "customer_id", toCol: "customer_id" }, direction: "out", matchPct: 100, reason: "" }],
  };
  assert.deepEqual(imodel.validateImportModel(good), []);
  assert.ok(imodel.validateImportModel({ entities: [], rels: [] }).length > 0);
  assert.ok(imodel.validateImportModel({ entities: [{ ...good.entities[0], label: "" }], rels: [] }).length > 0);
  assert.ok(imodel.validateImportModel({ entities: [{ ...good.entities[0], key: "missing" }], rels: [] }).length > 0);
  const dup = { ...good.entities[0], attrs: [{ column: "a", prop: "x", type: "" }, { column: "b", prop: "x", type: "" }] };
  assert.ok(imodel.validateImportModel({ entities: [dup], rels: [] }).length > 0);
  assert.ok(imodel.validateImportModel({ ...good, rels: [{ ...good.rels[0], to: "nope" }] }).length > 0);
  assert.ok(imodel.validateImportModel({ entities: [good.entities[0], { ...good.entities[0] }], rels: [] }).length > 0);
  assert.deepEqual(imodel.normalizeImportModel({ entities: [{ id: "", sourceId: "s", label: "A", key: "k", columns: [], kind: "file", reason: "" }], rels: [] }).entities[0].id, "entity-0");
  assert.deepEqual(imodel.normalizeImportModel(good).entities[0].columns, ["customer_id", "name"]);
  console.log("PASS: validateImportModel accepts good, rejects broken");
}
{
  assert.equal(imodel.coerceImportCell("42", "int"), 42);
  assert.equal(imodel.coerceImportCell("4x", "int"), "4x");
  assert.equal(imodel.coerceImportCell("True", "bool"), true);
  assert.equal(imodel.coerceImportCell("2024-05-01", "datetime"), "2024-05-01T00:00:00.000Z");
  assert.equal(imodel.coerceImportCell("48.85,2.35", "geo"), '{"type":"Point","coordinates":[2.35,48.85]}');
  assert.equal(imodel.coerceImportCell("42", ""), "42");
  console.log("PASS: coerceImportCell coerces, keeps raw on mismatch");
}
{
  assert.equal(itypes.keyPropOf({ key: "customer_id" }), "customer_id");
  assert.equal(itypes.keyPropOf({ key: "customer_id", attrs: [{ column: "customer_id", prop: "customerId", type: "int" }] }), "customerId");
  console.log("PASS: keyPropOf resolves renamed keys");
}
console.log("ALL IMPORT-MODEL TESTS PASSED");

// --- Scene snapshot property filter (direct import: pure, zero deps) ---
const snaplib = await import(pkg("app-core/src/lib/snapshot.ts"));
{
  const snap = {
    nodes: [
      { id: "a", cat: "Person", props: { name: "Al", ssn: "1", age: 3 } },
      { id: "b", cat: "Person", props: { name: "Bo" } },
    ],
    edges: [{ source: "a", target: "b", pred: "KNOWS", facets: { since: 2020, note: "x" } }],
  };
  assert.deepEqual(snaplib.filterSnapshot(snap, ["name"], []), {
    nodes: [
      { id: "a", cat: "Person", props: { name: "Al" } },
      { id: "b", cat: "Person", props: { name: "Bo" } },
    ],
    edges: [{ source: "a", target: "b", pred: "KNOWS", facets: {} }],
  });
  assert.deepEqual(snaplib.filterSnapshot(snap, ["name", "age"], ["since"]), {
    nodes: [
      { id: "a", cat: "Person", props: { name: "Al", age: 3 } },
      { id: "b", cat: "Person", props: { name: "Bo" } },
    ],
    edges: [{ source: "a", target: "b", pred: "KNOWS", facets: { since: 2020 } }],
  });
  console.log("PASS: filterSnapshot keeps only checked properties");
}
console.log("ALL SNAPSHOT TESTS PASSED");
