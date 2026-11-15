/**
 * UI-facing text must never leak absolute filesystem paths: sidecar and fs
 * errors routinely embed the store dir (e.g. "Could not start relate for
 * /home/…/projects/default: …"). Callers keep the full error for logs; what
 * reaches the status line and page notices goes through here.
 */
const PATH_RE = /(?:[A-Za-z]:[\\/]|~\/|\/(?:home|Users|var|tmp|private|mnt|media|opt|srv|data|app|root|etc)[\\/])[^\s·…]*/g;

export function redactPaths(s: string): string {
  return s.replace(PATH_RE, "…").replace(/[ \t]{2,}/g, " ").trim();
}

/**
 * Ledger Target cell: a human location, never a raw path. File-backed kinds
 * show the last segment (folder/bundle name); server URLs stay whole (the URL
 * IS the address); opaque store ids pass through.
 */
export function shortTarget(raw: string, kind: string): string {
  if (!raw) return raw;
  if (kind !== "path" && kind !== "bundle") return raw;
  const parts = raw.replace(/\\/g, "/").split("/").filter(Boolean);
  const last = parts[parts.length - 1] ?? raw;
  // A bare drive root ("C:/") has no basename: keep it whole.
  return last && !/^[A-Za-z]:$/.test(last) ? last : raw;
}
