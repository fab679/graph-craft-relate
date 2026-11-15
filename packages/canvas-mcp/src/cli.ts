#!/usr/bin/env node
/**
 * canvas-mcp: stdio MCP server driving the live graph-craft canvas.
 * Usage: canvas-mcp [--app-id ai.graphcraft.relate] [--bridge-file PATH] [--scope read|editor]
 */
import { runStdio } from "./server.js";

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const appId = flag("--app-id") ?? "ai.graphcraft.relate";
const bridgeFile = flag("--bridge-file");
const scope = flag("--scope") === "read" ? "read" : "editor";

// The bridge is always loopback: never let a proxy env var near it.
for (const k of ["NO_PROXY", "no_proxy"]) {
  const v = process.env[k] ?? "";
  if (!/(^|,)(\*|127\.0\.0\.1|localhost)(,|$)/.test(v)) {
    process.env[k] = v ? `${v},127.0.0.1,localhost` : "127.0.0.1,localhost";
  }
}

await runStdio({ appId, bridgeFile, scope }).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
