import { Router } from "express";
import Joi from "joi";

import * as auth from "../controllers/auth.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection, issueCsrfToken } from "../middleware/csrf";
import { authFailureLimiter, changePasswordLimiter, connectionFailureLimiter, loginLimiter } from "../middleware/rateLimiters";
import { validate } from "../middleware/validate";

// No policy checks on login beyond an upper bound, so the policy isn't leaked and
// oversized inputs can't be used to make password hashing expensive.
const loginSchema = Joi.object({
  body: Joi.object({
    email: Joi.string().trim().lowercase().email().max(254).required(),
    password: Joi.string().min(1).max(128).required(),
    // Second step, when the account uses one: six digits, or a backup code.
    code: Joi.string().trim().max(20).optional(),
  }).required(),
});

// The mobile app sends its refresh token in the body; the web sends nothing (cookie).
const refreshSchema = Joi.object({
  body: Joi.object({ refreshToken: Joi.string().max(256).optional() }).optional(),
});

const changePasswordSchema = Joi.object({
  body: Joi.object({
    currentPassword: Joi.string().min(1).max(128).required(),
    newPassword: Joi.string().min(8).max(128).required(),
  }).required(),
});

const motDePasse = Joi.string().min(1).max(128).required();
const code = Joi.string().trim().min(6).max(20).required();

export const authRouter = Router();

authRouter.get("/csrf", issueCsrfToken);

authRouter.use(csrfProtection);
authRouter.use(connectionFailureLimiter);

authRouter.post("/login", authFailureLimiter, validate(loginSchema), loginLimiter, auth.login);
authRouter.post("/refresh", authFailureLimiter, validate(refreshSchema), auth.refresh);
authRouter.post("/logout", validate(refreshSchema), auth.logout);
authRouter.post("/logout-all", requireAuth, auth.logoutAll);
authRouter.post("/change-password", authFailureLimiter, requireAuth, changePasswordLimiter, validate(changePasswordSchema), auth.changePassword);

// Second step at sign-in, for Super Admins.
const deuxEtapes = [requireAuth, requireRole("super_admin"), changePasswordLimiter] as const;
authRouter.post("/deux-etapes/preparer", ...deuxEtapes, validate(Joi.object({ body: Joi.object({ password: motDePasse }).required() })), auth.preparerDeuxEtapes);
authRouter.post("/deux-etapes/activer", ...deuxEtapes, validate(Joi.object({ body: Joi.object({ code }).required() })), auth.activerDeuxEtapes);
authRouter.post("/deux-etapes/desactiver", ...deuxEtapes, validate(Joi.object({ body: Joi.object({ password: motDePasse, code }).required() })), auth.desactiverDeuxEtapes);
