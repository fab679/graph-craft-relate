/**
 * Active-session holder: set once at boot/login, read by the sidecar
 * (DB credential) and the Agents panel (token display). One direction
 * only — session code never imports the store.
 */
import type { Session } from "./session";

let active: Session | null = null;

export const setActiveSession = (s: Session | null): void => {
  active = s;
};

export const getSessionInfo = () => active?.current() ?? null;

/** Sidecar `--auth` credential: the user's agent token (login required). */
export async function getDbCredential(): Promise<{ user: string; pass: string }> {
  const info = active?.current();
  if (!info || Date.parse(info.agentExpiresAt) <= Date.now()) {
    throw new Error("Login required");
  }
  return { user: "relate", pass: info.agentToken };
}
