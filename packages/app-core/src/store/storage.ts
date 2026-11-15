/**
 * Prefixed localStorage access; each craft keeps its own keys.
 * Slice 3: `scope(projectId)` namespaces keys per project; prefs listed
 * in GLOBAL_KEYS stay global, everything else migrates once via
 * `migrateLegacyKeys` (copy-then-flag, originals left in place).
 */
export interface Storage {
  load<T>(key: string, fallback: T): T;
  save(key: string, value: unknown): void;
  remove(key: string): void;
  /** raw string access (theme/accent/panel predate JSON storage) */
  loadRaw(key: string): string | null;
  saveRaw(key: string, value: string): void;
  /** keys held at this level (suffixes, unscopeds only on the base) */
  keys(): string[];
  /** project-scoped view; global prefs stay on the base storage */
  scope(projectId: string): Storage;
}

/** Prefs that stay global across projects (never migrated). */
export const GLOBAL_KEYS = ["theme", "accent", "panel", "omarchy-follow"];
const MIGRATED_KEY = "migrated-v1";

export function createStorage(prefix: string): Storage {
  const full = (key: string) => `${prefix}-${key}`;
  const scopedFull = (projectId: string, key: string) => `${prefix}~${projectId}~${key}`;
  const ls = (fn: () => string | null): string | null => {
    try {
      return typeof localStorage === "undefined" ? null : fn();
    } catch {
      return null;
    }
  };
  const self: Storage = {
    load<T>(key: string, fallback: T): T {
      try {
        return JSON.parse(ls(() => localStorage.getItem(full(key))) ?? "") ?? fallback;
      } catch {
        return fallback;
      }
    },
    save(key: string, value: unknown) {
      try {
        localStorage.setItem(full(key), JSON.stringify(value));
      } catch {
        /* session-only */
      }
    },
    remove(key: string) {
      try {
        localStorage.removeItem(full(key));
      } catch {
        /* ignore */
      }
    },
    loadRaw(key: string): string | null {
      return ls(() => localStorage.getItem(full(key)));
    },
    saveRaw(key: string, value: string) {
      try {
        localStorage.setItem(full(key), value);
      } catch {
        /* session-only */
      }
    },
    keys(): string[] {
      if (typeof localStorage === "undefined") return [];
      const out: string[] = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(`${prefix}-`) && !k.includes("~")) out.push(k.slice(prefix.length + 1));
        }
      } catch {
        /* ignore */
      }
      return out;
    },
    scope(projectId: string): Storage {
      const sfull = (key: string) => scopedFull(projectId, key);
      // Prefs listed in GLOBAL_KEYS stay on the base storage even when a
      // project-scoped view is in use (theme/accent/panel are app-wide).
      const isGlobal = (key: string) => GLOBAL_KEYS.includes(key);
      return {
        load<T>(key: string, fallback: T): T {
          if (isGlobal(key)) return self.load(key, fallback);
          try {
            return JSON.parse(ls(() => localStorage.getItem(sfull(key))) ?? "") ?? fallback;
          } catch {
            return fallback;
          }
        },
        save(key: string, value: unknown) {
          if (isGlobal(key)) return self.save(key, value);
          try {
            localStorage.setItem(sfull(key), JSON.stringify(value));
          } catch {
            /* session-only */
          }
        },
        remove(key: string) {
          if (isGlobal(key)) return self.remove(key);
          try {
            localStorage.removeItem(sfull(key));
          } catch {
            /* ignore */
          }
        },
        loadRaw(key: string): string | null {
          if (isGlobal(key)) return self.loadRaw(key);
          return ls(() => localStorage.getItem(sfull(key)));
        },
        saveRaw(key: string, value: string): void {
          if (isGlobal(key)) return self.saveRaw(key, value);
          try {
            localStorage.setItem(sfull(key), value);
          } catch {
            /* session-only */
          }
        },
        keys(): string[] {
          if (typeof localStorage === "undefined") return [];
          const out: string[] = [];
          const head = `${prefix}~${projectId}~`;
          try {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.startsWith(head)) out.push(k.slice(head.length));
            }
          } catch {
            /* ignore */
          }
          return out;
        },
        scope: () => {
          throw new Error("Storage.scope() does not nest");
        },
      };
    },
  };
  return self;
}

/**
 * One-time migration of legacy global keys into the default project's
 * scope. Copies (never moves), flags with the marker, and is a safe
 * no-op on re-runs. Returns true when it migrated something.
 */
export function migrateLegacyKeys(storage: Storage, projectId: string): boolean {
  if (storage.loadRaw(MIGRATED_KEY)) return false;
  const scoped = storage.scope(projectId);
  let moved = false;
  for (const key of storage.keys()) {
    if (GLOBAL_KEYS.includes(key) || key === MIGRATED_KEY) continue;
    const raw = storage.loadRaw(key);
    if (raw !== null && scoped.loadRaw(key) === null) {
      scoped.saveRaw(key, raw);
      moved = true;
    }
  }
  storage.saveRaw(MIGRATED_KEY, "1");
  return moved;
}
