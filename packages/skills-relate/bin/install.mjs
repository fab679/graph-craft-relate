#!/usr/bin/env node
/**
 * Install this package's agent skills.
 * Default: copy into ~/.agents/skills and link into common agent skill dirs.
 * `--target DIR` copies only to DIR; `--list` prints the bundled skills.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundled = join(root, "skills");
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(`Usage: ${process.argv[1]} [--target DIR] [--list] [--dry-run] [--no-mcp]`);
  console.log("Copies the bundled skills to ~/.agents/skills and links them into agent skill dirs.");
  console.log("Also writes the canvas MCP launcher and configures detected agent hosts.");
  console.log("--no-mcp skips the launcher and host configuration.");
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
const noMcp = args.includes("--no-mcp");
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
// A stable launcher for the bundled canvas MCP, so host configs can point at
// one absolute path instead of npx or a checkout.
const mcpFile = join(root, "mcp", "canvas-mcp.mjs");
const mcpLink = join(homedir(), ".agents", "bin", "graph-craft-canvas-mcp.mjs");
const launcher = join(homedir(), ".agents", "bin",
  process.platform === "win32" ? "graph-craft-canvas-mcp.cmd" : "graph-craft-canvas-mcp");
const mcpArgs = ["--app-id", "ai.graphcraft.relate"];
let mcpReady = false;
if (!noMcp && !onlyTarget && existsSync(mcpFile)) {
  const binDir = dirname(mcpLink);
  if (!dry) {
    mkdirSync(binDir, { recursive: true });
    rmSync(mcpLink, { force: true });
    rmSync(launcher, { force: true });
    if (process.platform === "win32") {
      copyFileSync(mcpFile, mcpLink);
      writeFileSync(launcher, `@echo off\r\nnode "${mcpLink}" %*\r\n`);
    } else {
      chmodSync(mcpFile, 0o755);
      symlinkSync(mcpFile, mcpLink);
      writeFileSync(launcher, `#!/bin/sh\nexec node "${mcpLink}" "$@"\n`, { mode: 0o755 });
    }
  }
  mcpReady = true;
  console.log(`\ncanvas MCP: ${mcpLink}`);
  console.log(`  node "${mcpLink}" --app-id ai.graphcraft.relate`);
} else if (!noMcp && !onlyTarget) {
  console.log("\ncanvas MCP bundle missing; reinstall the package (prepack builds it).");
} else if (noMcp) {
  console.log("\nSkipping canvas MCP and host configuration (--no-mcp).");
}

const win = process.platform === "win32";
const home = homedir();
const mcpName = "graph-craft-canvas";
const codeUser = win
  ? join(process.env.APPDATA || join(home, "AppData", "Roaming"), "Code", "User")
  : process.platform === "darwin"
    ? join(home, "Library", "Application Support", "Code", "User")
    : join(home, ".config", "Code", "User");
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const hasCmd = (c) => {
  try {
    const out = execFileSync(win ? "where" : "which", [c], { encoding: "utf8" }).trim().split(/\r?\n/)[0];
    if (!out) return false;
    // mise shims exist for tools that were never installed; do not run them.
    if (out.includes("/mise/shims/")) return existsSync(join(home, ".local/share/mise/installs", c));
    return true;
  } catch { return false; }
};
const run = (cmd, argv) => {
  if (dry) { console.log(`  would run: ${cmd} ${argv.join(" ")}`); return true; }
  try { execFileSync(cmd, argv, { stdio: "inherit" }); return true; }
  catch { console.log(`  could not run ${cmd} ${argv[0] ?? ""} (host may need manual setup)`); return false; }
};
const readJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return {}; } };
const writeJson = (p, data) => {
  if (dry) { console.log(`  would write ${p}`); return; }
  mkdirSync(dirname(p), { recursive: true });
  if (existsSync(p)) copyFileSync(p, `${p}.bak`);
  writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
};
const upsert = (p, path, entry) => {
  const data = readJson(p);
  let o = data;
  for (const k of path.slice(0, -1)) {
    if (!o[k] || typeof o[k] !== "object") o[k] = {};
    o = o[k];
  }
  o[path[path.length - 1]] = entry;
  writeJson(p, data);
  console.log(`  configured ${p}`);
};

function configureAgents() {
  const nodeArgs = [mcpLink, ...mcpArgs];
  const jsonEntry = { command: "node", args: [mcpLink, ...mcpArgs] };
  const localEntry = { type: "local", command: ["node", mcpLink, ...mcpArgs] };

  console.log("\nConfiguring detected agent hosts…");

  // JSON hosts: merge, never replace the whole file.
  if (isDir(join(home, ".cursor"))) {
    upsert(join(home, ".cursor", "mcp.json"), ["mcpServers", mcpName], jsonEntry);
  }
  if (isDir(join(home, ".codeium", "windsurf"))) {
    upsert(join(home, ".codeium", "windsurf", "mcp_config.json"), ["mcpServers", mcpName], jsonEntry);
  }
  if (isDir(join(home, ".config", "opencode"))) {
    upsert(join(home, ".config", "opencode", "opencode.json"), ["mcp", "servers", mcpName], localEntry);
  }
  if (isDir(codeUser)) {
    upsert(join(codeUser, "mcp.json"), ["servers", mcpName], { type: "stdio", ...jsonEntry });
  }

  // CLI hosts: remove our own entry first so re-installs are idempotent.
  if (hasCmd("claude")) {
    run("claude", ["mcp", "remove", mcpName]);
    run("claude", ["mcp", "add", "--scope", "user", "--transport", "stdio", mcpName, "--", "node", ...nodeArgs]);
  }
  if (hasCmd("codex")) {
    run("codex", ["mcp", "remove", mcpName]);
    run("codex", ["mcp", "add", mcpName, "--", "node", ...nodeArgs]);
  }
  if (hasCmd("copilot")) {
    run("copilot", ["mcp", "remove", mcpName]);
    run("copilot", ["mcp", "add", mcpName, "--", "node", ...nodeArgs]);
  }
  if (hasCmd("muse")) {
    run("muse", ["mcp", "remove", mcpName, "--user"]);
    run("muse", ["mcp", "add", mcpName, "--user", "--", "node", ...nodeArgs]);
  }
}

function detectExtras() {
  const extras = [
    { name: "Gemini CLI", dir: join(home, ".gemini"), file: "settings.json", key: "mcpServers" },
    { name: "Qwen Code", dir: join(home, ".qwen"), file: "settings.json", key: "mcpServers" },
    { name: "Crush", dir: join(home, ".config", "crush"), file: "crush.json", key: "mcp" },
    { name: "Continue", dir: join(home, ".continue"), file: "config.json", key: "mcpServers" },
    { name: "Zed", dir: join(home, ".config", "zed"), file: "settings.json", key: "context_servers" },
    { name: "Cline", dir: join(codeUser, "globalStorage", "saoudrizwan.claude-dev"), file: "settings.json", key: "mcpServers" },
    { name: "Roo Code", dir: join(codeUser, "globalStorage", "rooveterinaryinc.roo-cline"), file: "settings.json", key: "mcpServers" },
  ].filter((h) => isDir(h.dir));
  if (!extras.length) return;
  console.log("\nOther MCP-capable tools detected (not auto-configured):");
  for (const h of extras) {
    console.log(`  ${h.name}: add "${mcpName}" under "${h.key}" in ${join(h.dir, h.file)}`);
  }
  console.log("  Use the generic stdio command: node <launcher> --app-id ai.graphcraft.relate");
}

if (mcpReady && !onlyTarget && !noMcp) {
  configureAgents();
  detectExtras();
}
if (!onlyTarget && hasCmd("muse")) {
  console.log("\nInstalling Muse skills…");
  for (const name of skills) {
    if (dry) { console.log(`  would install ${name}`); continue; }
    try {
      execFileSync("muse", ["skills", "install", join(dest, name), "--scope", "user"], { stdio: "inherit" });
    } catch {
      console.log(`  ${name}: already installed or not accepted; leaving as-is`);
    }
  }
}

console.log("\nRestart agent hosts so they reload the skills and MCP.");
console.log("Muse skills: muse skills install ~/.agents/skills/<skill> --scope user");
