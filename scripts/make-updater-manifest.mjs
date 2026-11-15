#!/usr/bin/env node
/**
 * Build one complete latest.json for a release after every platform job has
 * uploaded its artifacts. tauri-action writes a manifest per job, so the last
 * job wins and macOS/Windows entries can disappear. This script reads the
 * release's assets and .sig files and writes the merged manifest.
 *
 * Usage: node scripts/make-updater-manifest.mjs <tag> <owner/repo>
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tag = process.argv[2];
const repo = process.argv[3];
if (!tag || !repo) {
  console.error("usage: make-updater-manifest.mjs <tag> <owner/repo>");
  process.exit(2);
}
const version = tag.replace(/^v/, "");
const gh = (args) => execFileSync("gh", args, { encoding: "utf8" });
const assets = JSON.parse(gh(["release", "view", tag, "-R", repo, "--json", "assets"]))
  .assets.map((a) => a.name);
const dir = mkdtempSync(join(tmpdir(), "gcr-manifest-"));
try {
  gh(["release", "download", tag, "-R", repo, "-p", "*.sig", "-D", dir, "--clobber"]);
  const sigs = new Map(readdirSync(dir).map((n) => [n, readFileSync(join(dir, n), "utf8").trim()]));
  const pick = (re) => assets.find((n) => re.test(n));
  const entry = (name, key) => {
    const sig = sigs.get(`${name}.sig`);
    if (!name || !sig) return;
    platforms[key] = {
      signature: sig,
      url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(name)}`,
    };
  };
  const platforms = {};
  entry(pick(/_amd64\.AppImage$/), "linux-x86_64");
  entry(pick(/_aarch64\.AppImage$/), "linux-aarch64");
  entry(pick(/_x64-setup\.exe$/), "windows-x86_64");
  entry(pick(/_(x64|x86_64)\.app\.tar\.gz$/), "darwin-x86_64");
  entry(pick(/_aarch64\.app\.tar\.gz$/), "darwin-aarch64");
  const manifest = {
    version,
    notes: `Signed desktop builds for Graph Craft Relate v${version}.`,
    pub_date: new Date().toISOString(),
    platforms,
  };
  const out = join(dir, "latest.json");
  writeFileSync(out, JSON.stringify(manifest, null, 2) + "\n");
  console.log(JSON.stringify(manifest.platforms, null, 2));
  gh(["release", "upload", tag, out, "-R", repo, "--clobber"]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
