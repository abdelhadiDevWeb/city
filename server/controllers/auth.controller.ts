import type { Request, Response } from "express";
import { authHintCookieOptions, cookieNames, refreshCookieOptions } from "../config/cookies";
import { publicAccount } from "../services/account.service";
import { audit } from "../services/audit.service";
import * as authService from "../services/auth.service";
import * as deuxEtapes from "../services/deuxEtapes.service";
import { AppError, asyncHandler } from "../utils/AppError";

function clientMeta(req: Request): authService.ClientMeta {
  return { ip: req.ip, userAgent: req.get("user-agent") };
}

// The mobile app has no cookie jar it controls, so it keeps the refresh token itself
// (in the device's secure storage) and sends it in the request body.
function isMobile(req: Request): boolean {
  return req.headers["x-mobile-app"] === "true";
}

async function sendSession(req: Request, res: Response, session: authService.Session): Promise<void> {
  const account = await publicAccount(session.account);
  if (isMobile(req)) {
    // Drop any cookie an older app version may still carry, so it can't be replayed.
    clearRefreshCookie(res);
    res.status(200).json({ ok: true, account, accessToken: session.accessToken, refreshToken: session.refreshToken });
    return;
  }
  res.cookie(cookieNames.refreshToken, session.refreshToken, refreshCookieOptions);
  res.cookie(cookieNames.authHint, "1", authHintCookieOptions);
  res.status(200).json({ ok: true, account, accessToken: session.accessToken });
}

function clearRefreshCookie(res: Response): void {
  const { maxAge: _maxAge, ...options } = refreshCookieOptions;
  res.clearCookie(cookieNames.refreshToken, options);
  const { maxAge: _hintMaxAge, ...hintOptions } = authHintCookieOptions;
  res.clearCookie(cookieNames.authHint, hintOptions);
}

function getRefreshToken(req: Request): string | undefined {
  const token = isMobile(req) ? (req.body as { refreshToken?: unknown } | undefined)?.refreshToken : req.cookies?.[cookieNames.refreshToken];
  return typeof token === "string" && token.length > 0 && token.length <= 256 ? token : undefined;
}

export const login = asyncHandler(async (req, res) => {
  const { email, password, code } = req.body as { email: string; password: string; code?: string };
  const account = await authService.login(email, password, code);
  await sendSession(req, res, await authService.createSession(account, clientMeta(req)));
});

export const refresh = asyncHandler(async (req, res) => {
  const token = getRefreshToken(req);
  if (!token) throw new AppError(401, "Invalid session");

  try {
    await sendSession(req, res, await authService.rotateSession(token, clientMeta(req)));
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
});

export const logout = asyncHandler(async (req, res) => {
  const token = getRefreshToken(req);
  if (token) await authService.revokeSession(token);
  clearRefreshCookie(res);
  res.status(204).end();
});

export const logoutAll = asyncHandler(async (req, res) => {
  await authService.revokeAllSessions(req.user!.sub);
  clearRefreshCookie(res);
  res.status(204).end();
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
  const session = await authService.changePassword(req.user!.sub, req.user!.roles, currentPassword, newPassword, clientMeta(req));
  await sendSession(req, res, session);
});

export const preparerDeuxEtapes = asyncHandler(async (req, res) => {
  res.status(200).json({ ok: true, ...(await deuxEtapes.preparer(req.user!.sub, req.body.password)) });
});

export const activerDeuxEtapes = asyncHandler(async (req, res) => {
  const codesSecours = await deuxEtapes.activer(req.user!.sub, req.body.code);
  await audit(req, { action: "deux-etapes.activer", targetType: "SuperAdmin", targetId: req.user!.sub, summary: "Connexion en deux étapes activée" });
  res.status(200).json({ ok: true, codesSecours });
});

export const desactiverDeuxEtapes = asyncHandler(async (req, res) => {
  await deuxEtapes.desactiver(req.user!.sub, req.body.password, req.body.code);
  await audit(req, { action: "deux-etapes.desactiver", targetType: "SuperAdmin", targetId: req.user!.sub, summary: "Connexion en deux étapes désactivée" });
  res.status(200).json({ ok: true });
});
