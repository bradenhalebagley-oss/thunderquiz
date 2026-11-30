import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const HOST_COOKIE = "tq_host";
const FOURTEEN_DAYS = 14 * 24 * 60 * 60;

const attempts = new Map<string, { count: number; resetAt: number }>();

export function hostPassword() {
  const fromEnv = process.env.HOST_PASSWORD?.trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "HOST_PASSWORD is required in production. Set it in the host environment before starting ThunderQuiz.",
    );
  }
  return "thunderbird";
}

export function assertHostPasswordConfigured() {
  hostPassword();
}

export function usingDefaultPassword() {
  return !process.env.HOST_PASSWORD?.trim() && process.env.NODE_ENV !== "production";
}

function secret() {
  return process.env.HOST_SECRET?.trim() || hostPassword();
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken() {
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + FOURTEEN_DAYS * 1000, nonce: randomBytes(8).toString("hex") }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null) {
  if (!token) return false;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(payload);
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { exp?: number };
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

export function passwordsMatch(input: string) {
  const expected = hostPassword();
  const left = Buffer.from(input);
  const right = Buffer.from(expected);
  if (left.length !== right.length) {
    timingSafeEqual(right, right);
    return false;
  }
  return timingSafeEqual(left, right);
}

export function parseCookies(header: string | undefined) {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function sessionFromRequest(req: IncomingMessage) {
  return verifySessionToken(parseCookies(req.headers.cookie)[HOST_COOKIE]);
}

export function sessionCookie(token: string, req: IncomingMessage) {
  const forwarded = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim();
  const parts = [
    `${HOST_COOKIE}=${token}`,
    "HttpOnly",
    "Path=/",
    `Max-Age=${FOURTEEN_DAYS}`,
    "SameSite=Lax",
  ];
  if (forwarded === "https") parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie() {
  return `${HOST_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`;
}

export function rateLimitLogin(ip: string) {
  const now = Date.now();
  const current = attempts.get(ip);
  if (!current || current.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  current.count += 1;
  return current.count <= 8;
}

export function clientIp(req: IncomingMessage) {
  const forwarded = String(req.headers["x-forwarded-for"] || "")
    .split(",")[0]
    .trim();
  return forwarded || req.socket.remoteAddress || "local";
}
