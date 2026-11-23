import { Router } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { MESSAGE_CHANNELS, type MessageChannel } from "../models/Message";
import { loadActiveAdmin } from "../services/auth.service";
import * as chat from "../services/chat.service";
import { AppError, asyncHandler } from "../utils/AppError";
import { objectId } from "./schemas";

const listSchema = Joi.object({
  query: Joi.object({
    channel: Joi.string().valid(...MESSAGE_CHANNELS).required(),
    with: Joi.when("channel", { is: "direct", then: objectId.required(), otherwise: Joi.forbidden() }),
    before: Joi.date().iso().optional(),
  }).required(),
});

export const chatRouter = Router();

chatRouter.use(requireAuth, csrfProtection);

// Sending goes through the socket (send_message); these routes load history.
chatRouter.get(
  "/messages",
  requireRole("resident"),
  validate(listSchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { channel: MessageChannel; with?: string; before?: Date };
    const messages = await chat.listMessages(req.user!.sub, { channel: q.channel, withUser: q.with, before: q.before });
    res.status(200).json({ ok: true, messages });
  }),
);

chatRouter.get(
  "/contacts",
  requireRole("resident"),
  asyncHandler(async (req, res) => {
    res.status(200).json({ ok: true, contacts: await chat.listContacts(req.user!.sub) });
  }),
);

chatRouter.delete(
  "/messages/:id",
  requireRole("admin", "sub_admin"),
  validate(Joi.object({ params: Joi.object({ id: objectId.required() }).required() })),
  asyncHandler(async (req, res) => {
    const admin = await loadActiveAdmin(req.user!.sub);
    if (!admin.idResidence) throw new AppError(403, "Aucune résidence attribuée");
    await chat.deleteMessage(String(admin.idResidence), req.params.id as string);
    res.status(200).json({ ok: true });
  }),
);
