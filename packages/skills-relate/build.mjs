#!/usr/bin/env node
/** Copy the Relate skill family into this npm package before packing. */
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
