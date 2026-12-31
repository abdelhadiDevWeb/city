import type { Request } from "express";
import rateLimit from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { getRedis } from "../db/redis";
import { hashToken, verifyAccessToken } from "../services/token.service";

// Each limiter needs its own prefix, otherwise they share (and add up) the same Redis counters.
function redisStoreIfEnabled(prefix: string): RedisStore | undefined {
  const redis = getRedis();
  if (!redis) return undefined;
  return new RedisStore({
    prefix,
    // `rate-limit-redis` expects a node-redis-like `sendCommand`.
    sendCommand: (...args: string[]) => (redis as any).call(...args),
  });
}

// Neighbours on the same Wi-Fi (and most mobile operators' customers) share one internet
// address, so limits follow the account when there is one. Only a verified token counts:
// an invented one falls back to the address.
export function accountKey(req: Request): string | null {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  try {
    return `u:${verifyAccessToken(token).sub}`;
  } catch {
    return null;
  }
}

const ipKey = (req: Request) => `ip:${req.ip}`;

export function loginKey(req: Request): string {
  const email = String((req.body as { email?: unknown } | undefined)?.email ?? "").trim().toLowerCase();
  return `${ipKey(req)}:${hashToken(email)}`;
}

// 120 requests a minute per account; 600 per address for everything not signed in (sign-in, photos).
export const globalLimiter = rateLimit({
  limit: (req) => (accountKey(req) ? 120 : 600),
  keyGenerator: (req) => accountKey(req) ?? ipKey(req),
  windowMs: 60 * 1000,
  message: { ok: false, message: "Too many requests" },
  legacyHeaders: false,
  standardHeaders: "draft-7",
  store: redisStoreIfEnabled("rl:global:"),
});

// X-Forwarded-For can be invented by whoever sends the request, which gives them a fresh limit
// each time. The address Render's network itself saw cannot. Visitors of the website all arrive
// through Vercel's few addresses, so these limits are wide: they only stop a flood.
export function connectionKey(req: Request): string {
  const vue = process.env.RENDER ? req.headers["cf-connecting-ip"] : undefined;
  const ip = (typeof vue === "string" && vue) || req.socket.remoteAddress || "?";
  // One IPv6 customer owns billions of addresses that share their first half.
  return `net:${ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") : ip}`;
}

export const connectionLimiter = rateLimit({
  limit: 3000,
  keyGenerator: connectionKey,
  skip: (req) => accountKey(req) !== null,
  windowMs: 60 * 1000,
  message: { ok: false, message: "Too many requests" },
  legacyHeaders: true,
  standardHeaders: false,
  store: redisStoreIfEnabled("rl:net:"),
});

const authMessage = { ok: false, message: "Too many auth attempts" };

// One address trying many accounts: only failures count, so a whole building can sign in at once.
export const authFailureLimiter = rateLimit({
  limit: 60,
  keyGenerator: ipKey,
  skipSuccessfulRequests: true,
  windowMs: 60 * 1000,
  message: authMessage,
  legacyHeaders: false,
  standardHeaders: "draft-7",
  store: redisStoreIfEnabled("rl:authfail:"),
});

export const connectionFailureLimiter = rateLimit({
  limit: 300,
  keyGenerator: connectionKey,
  skipSuccessfulRequests: true,
  windowMs: 60 * 1000,
  message: authMessage,
  legacyHeaders: false,
  standardHeaders: false,
  store: redisStoreIfEnabled("rl:netfail:"),
});

// One address insisting on one account. (The account itself also locks after 5 wrong passwords.)
export const loginLimiter = rateLimit({
  limit: 10,
  keyGenerator: loginKey,
  windowMs: 60 * 1000,
  message: authMessage,
  legacyHeaders: false,
  standardHeaders: "draft-7",
  store: redisStoreIfEnabled("rl:login:"),
});

export const changePasswordLimiter = rateLimit({
  limit: 10,
  keyGenerator: (req) => accountKey(req) ?? ipKey(req),
  windowMs: 60 * 1000,
  message: authMessage,
  legacyHeaders: false,
  standardHeaders: "draft-7",
  store: redisStoreIfEnabled("rl:changepwd:"),
});
