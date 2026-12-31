import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { estRevoque } from "./revocation.service";

export type JwtUser = {
  sub: string;
  roles: string[];
  idResidence?: string;
  idBatiment?: string;
  // Set while the account still uses a password chosen by someone else (first login).
  mustChangePassword?: boolean;
};

const ALGORITHM = "HS256";

export function signAccessToken(
  accountId: string,
  roles: string[],
  scope: { idResidence?: string; idBatiment?: string; mustChangePassword?: boolean } = {},
): string {
  // `t`: issued at, to the millisecond (the standard `iat` only counts whole seconds).
  const payload: Record<string, unknown> = { roles, t: Date.now() };
  if (scope.idResidence) payload.idResidence = scope.idResidence;
  if (scope.idBatiment) payload.idBatiment = scope.idBatiment;
  if (scope.mustChangePassword) payload.pwd = true;

  return jwt.sign(payload, env.jwt.accessSecret, {
    algorithm: ALGORITHM,
    subject: accountId,
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
    expiresIn: env.jwt.accessTtlSeconds,
    jwtid: crypto.randomUUID(),
  });
}

// Throws if the token is invalid, expired, revoked, or signed with any other algorithm.
export function verifyAccessToken(token: string): JwtUser {
  const decoded = jwt.verify(token, env.jwt.accessSecret, {
    algorithms: [ALGORITHM],
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
  });

  if (typeof decoded === "string" || !decoded.sub) throw new Error("Invalid token payload");
  const payload = decoded as jwt.JwtPayload;
  const roles = Array.isArray(payload.roles) ? payload.roles.filter((r): r is string => typeof r === "string") : [];
  const idResidence = typeof payload.idResidence === "string" ? payload.idResidence : undefined;
  const idBatiment = typeof payload.idBatiment === "string" ? payload.idBatiment : undefined;
  const sub = typeof payload.sub === "string" ? payload.sub : String(payload.sub);
  if (estRevoque(sub, typeof payload.t === "number" ? payload.t : (payload.iat ?? 0) * 1000)) throw new Error("Revoked token");
  return { sub, roles, idResidence, idBatiment, mustChangePassword: payload.pwd === true };
}

export function generateOpaqueToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// Human-friendly temporary password: no look-alike characters (0/O, 1/l/I), always mixed classes.
export function generateTemporaryPassword(length = 10): string {
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = lower + upper + digits;
  const pick = (set: string) => set[crypto.randomInt(set.length)]!;
  const chars = [pick(lower), pick(upper), pick(digits)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}
