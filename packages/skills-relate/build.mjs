#!/usr/bin/env node
/** Copy the Relate skill family into this npm package before packing. */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "..", "..", "skills");
const out = join(here, "skills");
const skills = [
  "graph-craft-canvas",
  "graph-craft-mcp-setup",
  "graph-craft-code-architecture",
  "graph-craft-agent-memory",
  "graph-craft-data-modeling",
  "graph-craft-collaboration",
];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const name of skills) {
  const src = join(source, name);
  if (!existsSync(join(src, "SKILL.md"))) throw new Error(`missing skill: ${src}`);
  cpSync(src, join(out, name), { recursive: true });
}
console.log(`relate skills: ${skills.length} copied`);
console.log(readdirSync(out).join("\n"));

// Ship the canvas MCP as one self-contained file so the skills package is a
// single install for both the skills and the live-canvas server. Users run:
//   npx -y -p graph-craft-relate-skills graph-craft-canvas-mcp --app-id ...
const canvasDir = join(here, "..", "canvas-mcp");
const canvasEntry = join(canvasDir, "dist", "cli.js");
const mcpDir = join(here, "mcp");
const mcpOut = join(mcpDir, "canvas-mcp.mjs");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
if (!existsSync(canvasEntry)) {
  console.log("building canvas MCP…");
  execFileSync(npm, ["run", "build"], { cwd: canvasDir, stdio: "inherit" });
}
mkdirSync(mcpDir, { recursive: true });
const esbuildName = process.platform === "win32" ? "esbuild.cmd" : "esbuild";
const esbuildCandidates = [
  join(here, "node_modules", ".bin", esbuildName),
  join(here, "..", "..", "node_modules", ".bin", esbuildName),
  join(here, "..", "..", "node_modules", ".pnpm", "node_modules", ".bin", esbuildName),
];
const esbuild = esbuildCandidates.find((p) => existsSync(p));
const bundleArgs = [canvasEntry, "--bundle", "--platform=node", "--format=esm", "--outfile=" + mcpOut];
if (esbuild) {
  execFileSync(esbuild, bundleArgs, { cwd: here, stdio: "inherit" });
} else {
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(npx, ["--yes", "esbuild@0.28.2", ...bundleArgs], { cwd: here, stdio: "inherit" });
}
console.log(`canvas MCP: ${mcpOut}`);
