# files

Backend-neutral file access behind the in-app browser: the `FileSystem`
interface, pure list/crumb helpers, and the filename matchers. The UI
lives in `src/pages/FilesPage.tsx`; desktop implements the interface
with Tauri fs + dialog (see the relate app's `tauri-fs.ts`).
