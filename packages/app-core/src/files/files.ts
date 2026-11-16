/**
 * Backend-neutral file access for the in-app file browser. Core defines
 * the interface and the pure list/crumb helpers; each craft's shell
 * injects the implementation (Tauri fs + dialog on desktop).
 */

export interface FileEntry {
  name: string;
  path: string;
  kind: "dir" | "file";
}

export interface FileSystem {
  list(dir: string): Promise<FileEntry[]>;
  mkdir(path: string): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  remove(path: string, recursive: boolean): Promise<void>;
  exists(path: string): Promise<boolean>;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  copyFile(src: string, dst: string): Promise<void>;
  /** Native multi-file picker (empty when the human cancels). */
  pickFiles(title: string): Promise<string[]>;
  /** Native save picker; null when the human cancels. */
  saveFile(title: string, defaultName: string, filters?: { name: string; extensions: string[] }[]): Promise<string | null>;
  /** Reveal a path in the OS file manager. */
  reveal(path: string): Promise<void>;
}

/** Directories first, then names alphabetically (case-insensitive). */
export function sortEntries(rows: FileEntry[]): FileEntry[] {
  return [...rows].sort((a, b) =>
    a.kind === b.kind
      ? a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
      : a.kind === "dir" ? -1 : 1);
}

/** Breadcrumb segments with cumulative paths (POSIX + Windows shapes). */
export function crumbs(dir: string): { label: string; path: string }[] {
  const norm = dir.replace(/\\/g, "/");
  const parts = norm.split("/").filter(Boolean);
  const out: { label: string; path: string }[] = [];
  let rest = parts;
  if (/^[A-Za-z]:$/.test(parts[0] ?? "")) {
    out.push({ label: `${parts[0]}/`, path: `${parts[0]}/` });
    rest = parts.slice(1);
  } else if (norm.startsWith("/")) {
    out.push({ label: "/", path: "/" });
  }
  const acc: string[] = out.length && out[0].label !== "/" ? [parts[0]] : [];
  for (const seg of rest) {
    acc.push(seg);
    const p = acc.join("/");
    out.push({ label: seg, path: norm.startsWith("/") ? `/${p}` : p });
  }
  return out;
}

export const isBundle = (name: string): boolean => name.toLowerCase().endsWith(".rl");
/** Scene files: current `.graphcraftrelate`, legacy `.perspective.json` still opens. */
export const SCENE_FILE_EXT = ".graphcraftrelate";
export const isPerspective = (name: string): boolean => {
  const lower = name.toLowerCase();
  return lower.endsWith(SCENE_FILE_EXT) || lower.endsWith(".perspective.json");
};
