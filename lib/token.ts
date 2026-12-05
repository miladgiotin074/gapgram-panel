const encoder = new TextEncoder();

function secret() {
  return process.env.ADMIN_SECRET || "";
}

function toBase64Url(value: string) {
  const bytes = encoder.encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded + "=".repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(pad);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function hmacHex(value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function authConfigured() {
  if (process.env.NODE_ENV === "production") {
    return Boolean(process.env.ADMIN_SECRET && process.env.ADMIN_SECRET.length >= 16);
  }
  return true;
}

export async function signSession(username: string) {
  const body = toBase64Url(
    JSON.stringify({ u: username, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })
  );
  return `${body}.${await hmacHex(body)}`;
}

export async function verifySession(token: string | undefined) {
  if (!token || !authConfigured()) return false;
  const [body, signature] = token.split(".");
  if (!body || !signature) return false;
  const expected = await hmacHex(body);
  if (!safeEqual(signature, expected)) return false;
  try {
    const payload = JSON.parse(fromBase64Url(body)) as { u?: string; exp?: number };
    return Boolean(payload.u) && typeof payload.exp === "number" && payload.exp > Date.now();
  } catch {
    return false;
  }
}
