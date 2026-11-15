import { createRoot } from 'react-dom/client';
import { App, createStorage, type AuthApi } from '@graph-craft/core';
import '@graph-craft/core/styles.css';
import '@graph-craft/core/gc.css';
import { TARGET_KEY, relateStore } from './store/relate-store';
import { relateProjects } from './store/projects';
import { tauriFs } from './tauri-fs';
import { tauriMcpTransport } from './tauri-transport';
import { isDesktop } from './store/drivers/sidecar-cmd';
import { cleanupStaleSidecars } from './store/drivers/sidecar';
import { CliRunner } from './store/drivers/cli';
import { OpfsRunner } from './store/drivers/opfs';
import { SystemDb } from './system/db';
import { Session } from './system/session';
import { setActiveSession } from './system/current';
import { appDataDir, join } from '@tauri-apps/api/path';
import { getVersion } from '@tauri-apps/api/app';
import { OPEN_FILE_EVENT, getOmarchyTheme, getStartupPath, initCloseGuard, initRuntimeIntake, lockAgentAccess, publishAgentToken, readOpenFile } from './desktop';
import { listen } from '@tauri-apps/api/event';
import { UpdateToast } from './UpdateToast';

const storage = createStorage('gcr');

function dispatchPerspective(path: string, text: string) {
  const name = path.split(/[/\\]/).pop() || "scene.graphcraftrelate";
  window.dispatchEvent(new CustomEvent(OPEN_FILE_EVENT, { detail: { name, text } }));
}

async function boot() {
  const desktop = isDesktop();
  const version = desktop ? await getVersion().catch(() => "") : "";
  // Reap sidecars left behind by a crash/reload before opening anything.
  if (desktop) await cleanupStaleSidecars().catch(() => {});
  // Hidden system DB: CLI one-shots on desktop, OPFS worker on web.
  const system = new SystemDb(desktop
    ? new CliRunner(await join(await appDataDir(), "system"))
    : new OpfsRunner("__system"));
  relateStore.systemDb = system;
  const projects = relateProjects(storage, system);
  await projects.init();

  // Session: restore or gate on the AuthPage.
  const pointer = {
    get: (): string | null => {
      try {
        return localStorage.getItem("gcr-session");
      } catch {
        return null;
      }
    },
    set: (id: string | null): void => {
      try {
        if (id) localStorage.setItem("gcr-session", id);
        else localStorage.removeItem("gcr-session");
      } catch {
        /* session-only */
      }
    },
  };
  const session = new Session(system, pointer);
  setActiveSession(session);
  const info = await session.boot().catch(() => null);
  if (info && desktop) await publishAgentToken(info.agentToken).catch(() => {});
  const firstRun = !(await system.hasUsers().catch(() => true));
  const auth: AuthApi = {
    whoami: () => {
      const cur = session.current();
      return cur ? { name: cur.user } : null;
    },
    createAccount: async (name, pass) => {
      const i = await session.createAccount(name, pass);
      if (desktop) await publishAgentToken(i.agentToken).catch(() => {});
      return { name: i.user };
    },
    login: async (name, pass) => {
      const i = await session.login(name, pass);
      if (desktop) await publishAgentToken(i.agentToken).catch(() => {});
      return { name: i.user };
    },
    logout: async () => {
      await session.logout();
      if (desktop) {
        // Revoke both surfaces: no published bridge credential and no live
        // sidecar still serving the DB MCP with the old token.
        await relateStore.closeAgentAccess();
        await lockAgentAccess().catch(() => {});
      }
    },
  };

  // Desktop has no OPFS: fresh installs start on a real-file project
  // under the app-data dir (the sidecar creates the store on first open).
  if (desktop && !localStorage.getItem(TARGET_KEY)) {
    try {
      await relateStore.setTarget(await join(await appDataDir(), "projects", "default"));
    } catch {
      /* fall through to the web default; the error surfaces honestly */
    }
  }
  // A launch file adopts before first render (no wasted load + reload).
  const initial = await getStartupPath();
  let pending: { path: string; text: string } | null = null;
  if (initial) {
    const lower = initial.toLowerCase();
    if (lower.endsWith(".rl")) await projects.adopt(initial);
    else if (lower.endsWith(".graphcraftrelate") || lower.endsWith(".perspective.json")) {
      try {
        pending = { path: initial, text: await readOpenFile(initial) };
      } catch {
        /* Explorer reports nothing to import */
      }
    }
  }
  createRoot(document.getElementById('root')!).render(
    <>
      <App
        store={relateStore} storage={storage} projects={projects}
        mcpTransport={desktop ? tauriMcpTransport : undefined}
        fs={desktop ? tauriFs : undefined}
        auth={auth} initialAuthed={!!info} authFirstRun={firstRun}
        version={version}
        omarchy={desktop ? { load: getOmarchyTheme, subscribe: (fn) => listen('omarchy-theme-changed', fn) } : undefined}
      />
      <UpdateToast />
    </>,
  );
  void initRuntimeIntake((path) => openPath(path, projects));
  void initCloseGuard();
  if (pending) {
    const p = pending;
    setTimeout(() => dispatchPerspective(p.path, p.text), 0);
  }
}

function openPath(path: string, projects: ReturnType<typeof relateProjects>) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".rl")) {
    void projects.open(path).catch(() => {});
  } else if (lower.endsWith(".graphcraftrelate") || lower.endsWith(".perspective.json")) {
    readOpenFile(path).then(
      (text) => dispatchPerspective(path, text),
      () => {},
    );
  }
}

void boot();
