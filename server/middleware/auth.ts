import type { RequestHandler } from "express";
import { SuperAdmin } from "../models/SuperAdmin";
import { verifyAccessToken, type JwtUser } from "../services/token.service";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: JwtUser;
    }
  }
}

function getBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== "string") return null;
  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer") return null;
  if (!token) return null;
  return token;
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const token = getBearerToken(req.headers.authorization);
  if (!token) return res.status(401).json({ ok: false, message: "Missing token" });

  let user: JwtUser;
  try {
    user = verifyAccessToken(token);
  } catch {
    return res.status(401).json({ ok: false, message: "Invalid token" });
  }
  req.user = user;

  // First login with a password someone else chose: only the password change itself (and
  // reading your own account / signing out) is allowed until it is replaced.
  if (user.mustChangePassword && !ALLOWED_BEFORE_PASSWORD_CHANGE.includes(pathOf(req.originalUrl))) {
    return res.status(403).json({ ok: false, code: "PASSWORD_CHANGE_REQUIRED", message: "Vous devez changer votre mot de passe avant de continuer." });
  }
  return next();
};

const ALLOWED_BEFORE_PASSWORD_CHANGE = ["/api/auth/change-password", "/api/me", "/api/auth/logout", "/api/auth/logout-all"];

function pathOf(url: string): string {
  return (url.split("?")[0] ?? "").replace(/\/+$/, "").toLowerCase();
}

export function requireRole(...allowed: string[]): RequestHandler {
  return async (req, res, next) => {
    const roles = req.user?.roles ?? [];
    if (!allowed.some((role) => roles.includes(role))) return res.status(403).json({ ok: false, message: "Forbidden" });
    // Admins are rechecked by loadActiveAdmin; a deleted Super Admin's token must stop working too.
    if (roles.includes("super_admin")) {
      try {
        if (!(await SuperAdmin.exists({ _id: req.user!.sub }))) return res.status(401).json({ ok: false, message: "Invalid token" });
      } catch (err) {
        return next(err);
      }
    }
    return next();
  };
}
