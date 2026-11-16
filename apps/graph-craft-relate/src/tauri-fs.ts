/**
 * Desktop FileSystem over Tauri fs + dialog + opener. Imported only by
 * the desktop-capable entry; browsers never construct it.
 */
import { open as pickOpen, save as pickSave } from "@tauri-apps/plugin-dialog";
import {
  copyFile, exists, mkdir, readDir, readTextFile, remove, rename, writeTextFile,
} from "@tauri-apps/plugin-fs";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { homeDir, join } from "@tauri-apps/api/path";
import type { FileSystem } from "@graph-craft/core";

export const tauriFs: FileSystem = {
  list: async (dir) => {
    const rows = await readDir(dir);
    const out = [];
    for (const e of rows) {
      out.push({ name: e.name, path: await join(dir, e.name), kind: (e.isDirectory ? "dir" : "file") as "dir" | "file" });
    }
    return out;
  },
  mkdir: (path) => mkdir(path, { recursive: true }).then(() => {}),
  rename: (oldPath, newPath) => rename(oldPath, newPath).then(() => {}),
  remove: (path, recursive) => remove(path, { recursive }).then(() => {}),
  exists: (path) => exists(path),
  readText: (path) => readTextFile(path),
  writeText: (path, text) => writeTextFile(path, text).then(() => {}),
  copyFile: (src, dst) => copyFile(src, dst).then(() => {}),
  pickFiles: async (title) => {
    const picked = await pickOpen({ title, multiple: true });
    if (!picked) return [];
    return Array.isArray(picked) ? picked : [picked];
  },
  saveFile: async (title, defaultName, filters) => {
    // An absolute default path avoids GTK treating a bare filename as a
    // folder and opening an unusable chooser.
    let defaultPath = defaultName;
    try { defaultPath = await join(await homeDir(), defaultName); } catch { /* keep the bare name */ }
    const picked = await pickSave({ title, defaultPath, filters });
    return picked ?? null;
  },
  reveal: (path) => revealItemInDir(path).then(() => {}),
};
