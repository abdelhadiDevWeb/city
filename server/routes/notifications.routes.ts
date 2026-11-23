import { Router } from "express";
import Joi from "joi";
import * as notifications from "../controllers/notifications.controller";
import { requireAuth } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";

const tokenSchema = Joi.object({ body: Joi.object({ token: Joi.string().trim().min(1).max(255).required() }).required() });

export const notificationsRouter = Router();

// Push token registration and unregistration
notificationsRouter.post("/push-token", requireAuth, csrfProtection, validate(tokenSchema), notifications.registerPushToken);
notificationsRouter.delete("/push-token", requireAuth, csrfProtection, validate(tokenSchema), notifications.unregisterPushToken);
