#!/usr/bin/env node
/**
 * Install this package's agent skills.
 * Default: copy into ~/.agents/skills and link into common agent skill dirs.
 * `--target DIR` copies only to DIR; `--list` prints the bundled skills.
 */
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, rmSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundled = join(root, "skills");
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(`Usage: ${process.argv[1]} [--target DIR] [--list] [--dry-run]`);
  console.log("Copies the bundled skills to ~/.agents/skills and links them into agent skill dirs.");
  process.exit(0);
}
const skills = existsSync(bundled)
  ? readdirSync(bundled).filter((n) => existsSync(join(bundled, n, "SKILL.md")))
  : [];
if (!skills.length) {
  console.error("No bundled skills found. Reinstall the package (prepack builds them).");
  process.exit(1);
}
if (args.includes("--list")) {
  console.log(skills.join("\n"));
  process.exit(0);
}
const dry = args.includes("--dry-run");
const targetIdx = args.indexOf("--target");
const onlyTarget = targetIdx >= 0 ? args[targetIdx + 1] : "";
if (targetIdx >= 0 && !onlyTarget) {
  console.error("--target needs a directory");
  process.exit(2);
}
const globalDir = join(homedir(), ".agents", "skills");
const dest = onlyTarget ? onlyTarget : globalDir;
const agentDirs = onlyTarget ? [] : [
  join(homedir(), ".claude", "skills"),
  join(homedir(), ".cursor", "skills"),
  join(homedir(), ".config", "agents", "skills"),
  join(homedir(), ".config", "opencode", "skills"),
  join(homedir(), ".copilot", "skills"),
  join(homedir(), ".codex", "skills"),
];
console.log(`${dry ? "would install" : "installing"} ${skills.length} skill(s) → ${dest}`);
for (const name of skills) {
  const src = join(bundled, name);
  const dst = join(dest, name);
  if (!dry) {
    rmSync(dst, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    cpSync(src, dst, { recursive: true });
  }
  console.log(`  ${name}`);
}
for (const dir of agentDirs) {
  if (!dry) mkdirSync(dir, { recursive: true });
  for (const name of skills) {
    const link = join(dir, name);
    const rel = relative(dir, join(dest, name));
    if (dry) { console.log(`  link ${link} → ${rel}`); continue; }
    try {
      if (lstatSync(link).isSymbolicLink()) rmSync(link, { force: true });
      else rmSync(link, { recursive: true, force: true });
    } catch { /* absent */ }
    try { symlinkSync(rel, link, "junction"); }
    catch { cpSync(join(dest, name), link, { recursive: true }); }
    console.log(`  linked ${link}`);
  }
}
console.log("\nRestart agent hosts so they reload the skills.");
console.log("Muse: muse skills install ~/.agents/skills/<skill> --scope user");
