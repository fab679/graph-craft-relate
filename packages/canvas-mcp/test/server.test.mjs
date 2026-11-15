/**
 * End-to-end protocol test: a fake loopback bridge mirrors the Rust bridge,
 * the real stdio server is spawned, and every tool call is asserted through
 * the MCP client. No desktop app required.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer as createHttp } from "node:http";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "..", "dist", "cli.js");
const TOKEN = "test-token";
const PROJECTS = [
  { id: "p1", label: "Project One", kind: "path", detail: "p1" },
  { id: "p2", label: "Project Two", kind: "path", detail: "p2" },
];

function fakeBridge() {
  const calls = [];
  const results = new Map();
  const overrides = new Map();
  const patch = { board: "canvas", project: "p1", projectLabel: "Project One", rev: "rev-1", selection: [], view: { x: 0, y: 0, k: 1 }, dirty: 0, sceneNodes: 2, sceneEdges: 1 };
  const respond = (body) => {
    const override = overrides.get(body.cmd);
    if (override) return override;
    switch (body.cmd) {
      case "listProjects": return { ok: true, result: PROJECTS };
      case "getProjectInfo": return { ok: true, result: { ...PROJECTS[0], current: true, info: { nodes: 2, rels: 1 } } };
      case "canvas_not_ready": return { ok: false, error: "canvas_not_ready" };
      case "dirty_board": return { ok: false, error: "dirty_board", result: { rev: "rev-2" } };
      case "exportPNG": return { ok: true, result: "data:image/png;base64,AAAA" };
      default: return { ok: true, result: { cmd: body.cmd, args: body.args ?? null } };
    }
  };
  const server = createHttp((req, res) => {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${TOKEN}`) { res.writeHead(401); res.end("{}"); return; }
    let raw = "";
    req.on("data", (d) => { raw += d; });
    req.on("end", () => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (req.method === "POST" && url.pathname === "/cmd") {
        const body = JSON.parse(raw);
        calls.push(body);
        results.set(body.id, respond(body));
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"accepted":true}');
        return;
      }
      if (req.method === "GET" && url.pathname === "/result") {
        const id = url.searchParams.get("id");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(results.get(id) ?? { ok: false, error: "timeout" }));
        return;
      }
      if (req.method === "GET" && url.pathname === "/patch") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(patch));
        return;
      }
      res.writeHead(404); res.end("{}");
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({
      server, calls, port: server.address().port,
      fail: (cmd, result) => overrides.set(cmd, result),
    }));
  });
}

async function connect(port, extraArgs = []) {
  const dir = mkdtempSync(join(tmpdir(), "gc-mcp-"));
  const bridgeFile = join(dir, "canvas-mcp.json");
  writeFileSync(bridgeFile, JSON.stringify({ port, token: TOKEN, pid: process.pid, version: 1 }));
  const client = new Client({ name: "gc-test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "--bridge-file", bridgeFile, ...extraArgs] }));
  return { client, dir };
}

function parse(res) {
  const c = res.content?.[0];
  return c?.type === "text" ? JSON.parse(c.text) : c;
}

test("tool surface: read/write annotations, destructive confirmations, unique names", async () => {
  const bridge = await fakeBridge();
  const { client, dir } = await connect(bridge.port);
  try {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    assert.equal(new Set(names).size, names.length, "tool names are unique");
    assert.ok(names.includes("get_canvas_state"));
    assert.ok(names.includes("run_algorithm"));
    assert.ok(names.includes("delete_project"));
    const read = tools.find((t) => t.name === "get_scene");
    assert.equal(read.annotations?.readOnlyHint, true);
    const del = tools.find((t) => t.name === "delete_project");
    assert.equal(del.annotations?.destructiveHint, true);
    assert.ok(del.inputSchema.required?.includes("name") || JSON.stringify(del.inputSchema).includes("name"));
  } finally {
    await client.close();
    bridge.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("get_canvas_state returns the bridge patch", async () => {
  const bridge = await fakeBridge();
  const { client, dir } = await connect(bridge.port);
  try {
    const res = await client.callTool({ name: "get_canvas_state", arguments: {} });
    const patch = parse(res);
    assert.equal(patch.board, "canvas");
    assert.equal(patch.project, "p1");
    assert.equal(patch.rev, "rev-1");
  } finally {
    await client.close();
    bridge.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("commands forward args + base_rev; unknown project is typed", async () => {
  const bridge = await fakeBridge();
  const { client, dir } = await connect(bridge.port);
  try {
    const sel = await client.callTool({ name: "select", arguments: { ids: ["a", "b"], base_rev: "rev-1" } });
    assert.equal(sel.isError, undefined);
    const call = bridge.calls.find((c) => c.cmd === "select");
    assert.deepEqual(call.args, ["a", "b"]);
    assert.equal(call.base_rev, "rev-1");

    const bad = await client.callTool({ name: "open_project", arguments: { id: "nope" } });
    assert.equal(bad.isError, true);
    assert.equal(parse(bad).error, "unknown_project");
  } finally {
    await client.close();
    bridge.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("typed errors: canvas_not_ready, dirty_board patch, confirmation mismatch", async () => {
  const bridge = await fakeBridge();
  const { client, dir } = await connect(bridge.port);
  try {
    bridge.fail("getViewState", { ok: false, error: "canvas_not_ready" });
    const unavailable = await client.callTool({ name: "get_view_state", arguments: {} });
    assert.equal(unavailable.isError, true);
    assert.equal(parse(unavailable).error, "canvas_not_ready");

    bridge.fail("select", { ok: false, error: "dirty_board", result: { rev: "rev-2" } });
    const dirty = await client.callTool({ name: "select", arguments: { ids: [] } });
    assert.equal(dirty.isError, true);
    assert.equal(parse(dirty).error, "dirty_board");
    assert.equal(parse(dirty).patch.rev, "rev-2");

    const mismatch = await client.callTool({ name: "delete_project", arguments: { id: "p1", name: "Wrong" } });
    assert.equal(mismatch.isError, true);
    assert.equal(parse(mismatch).error, "confirmation_mismatch");
  } finally {
    await client.close();
    bridge.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("read scope hides write tools", async () => {
  const bridge = await fakeBridge();
  const { client, dir } = await connect(bridge.port, ["--scope", "read"]);
  try {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    assert.ok(names.includes("get_scene"));
    assert.ok(!names.includes("select"));
    assert.ok(!names.includes("delete_project"));
    assert.ok(names.every((n) => tools.find((t) => t.name === n).annotations?.readOnlyHint === true));
  } finally {
    await client.close();
    bridge.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
