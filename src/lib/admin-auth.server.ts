export const ADMIN_SESSION_COOKIE = "dorama_admin_session";

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const SESSION_SECRET_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function getAdminConfig() {
  const password = process.env["ADMIN_PASSWORD"];
  const sessionSecret = process.env["ADMIN_SESSION_SECRET"];
  if (!password || !sessionSecret || !SESSION_SECRET_PATTERN.test(sessionSecret)) return undefined;
  return { password, sessionSecret };
}

export function isAdminAuthConfigured(): boolean {
  return !!getAdminConfig();
}

export function isAdminPasswordValid(candidate: string): boolean {
  const config = getAdminConfig();
  return !!config && constantTimeEqual(candidate, config.password);
}

export async function createAdminSessionValue(now = Date.now()): Promise<string> {
  const config = getAdminConfig();
  if (!config) throw new Error("Admin authentication is not configured.");

  const expiresAt = String(now + SESSION_TTL_SECONDS * 1000);
  return `${expiresAt}.${await sign(expiresAt, config.sessionSecret)}`;
}

export async function hasAdminSession(request: Request, now = Date.now()): Promise<boolean> {
  const config = getAdminConfig();
  if (!config) return false;

  const cookie = request.headers.get("cookie");
  if (!cookie) return false;
  const value = cookieValue(cookie, ADMIN_SESSION_COOKIE);
  if (!value) return false;

  const [expiresAt, signature, extra] = value.split(".");
  const expiry = Number(expiresAt);
  if (
    !expiresAt ||
    extra !== undefined ||
    !signature ||
    !Number.isSafeInteger(expiry) ||
    expiry <= now
  )
    return false;

  const expected = await sign(expiresAt, config.sessionSecret);
  return constantTimeEqual(signature, expected);
}

async function sign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cookieValue(cookie: string, name: string): string | undefined {
  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator >= 0 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}

function constantTimeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  if (leftBytes.length !== rightBytes.length) return false;

  let difference = 0;
  for (let i = 0; i < leftBytes.length; i++) difference |= leftBytes[i]! ^ rightBytes[i]!;
  return difference === 0;
}
