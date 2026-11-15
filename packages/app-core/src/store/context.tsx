import { createContext, useContext, type ReactNode } from "react";
import type { GraphStore } from "./types";
import type { Storage } from "./storage";
import type { ProjectStore } from "./projects";

export interface StoreEnv {
  store: GraphStore;
  /** Project-scoped storage for the open project. */
  storage: Storage;
  /** Unscoped storage (global prefs, project registry). */
  globalStorage: Storage;
  projects: ProjectStore;
}

const StoreContext = createContext<StoreEnv | null>(null);

export function StoreProvider(p: { env: StoreEnv; children: ReactNode }) {
  return <StoreContext.Provider value={p.env}>{p.children}</StoreContext.Provider>;
}

export function useStore(): StoreEnv {
  const env = useContext(StoreContext);
  if (!env) throw new Error("useStore must be used inside <StoreProvider>");
  return env;
}
