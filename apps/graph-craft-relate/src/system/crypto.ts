/**
 * Auth cryptography (no dependencies): PBKDF2 password hashing over
 * WebCrypto, random tokens, SHA-256 digests. Runs in browsers, the
 * Tauri webview, and Node (global WebCrypto) for tests.
 */

const te = new TextEncoder();

const b64url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  const b64 = typeof btoa !== "undefined" ? btoa(s) : Buffer.from(s, "binary").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const hex = (bytes: Uint8Array): string =>
  [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** URL-safe random token (default 32 bytes ≈ 43 chars). */
export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return b64url(a);
}

export async function sha256hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", te.encode(input));
  return hex(new Uint8Array(digest));
}

const ITERATIONS = 100_000;

/** PBKDF2-SHA256 password hash (salt + hash both base64url). */
export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const saltBytes: Uint8Array<ArrayBuffer> = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);
  const key = await globalThis.crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations: ITERATIONS, hash: "SHA-256" },
    key, 256,
  );
  return { salt: b64url(saltBytes), hash: b64url(new Uint8Array(bits)) };
}

const unb64url = (s: string): Uint8Array<ArrayBuffer> => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = typeof atob !== "undefined" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export async function verifyPassword(password: string, salt: string, expectedHash: string): Promise<boolean> {
  try {
    const key = await globalThis.crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await globalThis.crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: unb64url(salt), iterations: ITERATIONS, hash: "SHA-256" },
      key, 256,
    ));
    const actual = b64url(bits);
    if (actual.length !== expectedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
    return diff === 0;
  } catch {
    return false;
  }
}
