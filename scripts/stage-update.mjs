#!/usr/bin/env node
/**
 * Stage a signed release for the public Pages update channel.
 *
 *   node scripts/stage-update.mjs \
 *     --site ../graph-craft-relate-site/graph-craft-relate \
 *     --release ./release-assets \
 *     --base-url https://fab679.github.io/graph-craft-relate/updates
 *
 * Copies installers + .sig files and rewrites latest.json URLs to the public
 * base URL. Review and commit the site repo afterwards. Never put a token in
 * the app or in the manifest.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, join, resolve } from "node:path";

const args = process.argv.slice(2);
const get = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : "";
};
const site = get("--site");
const release = get("--release");
const base = (get("--base-url") || "").replace(/\/+$/, "");
if (!site || !release || !base) {
  console.error("usage: stage-update.mjs --site <site/graph-craft-relate> --release <dir> --base-url <url>");
  process.exit(2);
}
const out = join(resolve(site), "updates");
mkdirSync(out, { recursive: true });
const keep = /\.(AppImage|deb|rpm|dmg|exe|msi|zip|tar\.gz|sig)$/i;
const files = readdirSync(release).filter((f) => keep.test(f) && statSync(join(release, f)).isFile());
for (const f of files) copyFileSync(join(release, f), join(out, f));
const sums = files.map((f) => {
  const hash = createHash("sha256").update(readFileSync(join(release, f))).digest("hex");
  return `${hash}  ${f}`;
}).join("\n");
writeFileSync(join(out, "SHA256SUMS"), sums + "\n");
const manifestPath = join(release, "latest.json");
if (!existsSync(manifestPath)) {
  console.error("latest.json not found in the release directory");
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
for (const entry of Object.values(manifest.platforms ?? {})) {
  const url = String(entry?.url ?? "");
  if (url) entry.url = `${base}/${basename(url)}`;
}
writeFileSync(join(out, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`staged ${files.length} artifact(s) + latest.json + SHA256SUMS → ${out}`);
console.log("Review, commit, and push the site repo. The app checks this manifest on launch.");
