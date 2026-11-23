import { Router } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { listAudit } from "../services/audit.service";
import { loadActiveAdmin } from "../services/auth.service";
import { AppError, asyncHandler } from "../utils/AppError";
import { objectId } from "./schemas";

export const auditRouter = Router();

// GET only, so no CSRF check is needed.
// Super Admin: every entry (optionally one residence). Admin: their residence only.
auditRouter.get(
  "/",
  requireAuth,
  requireRole("super_admin", "admin"),
  validate(
    Joi.object({
      query: Joi.object({
        idResidence: objectId.optional(),
        before: Joi.date().iso().optional(),
        limit: Joi.number().integer().min(1).max(500).optional(),
      }).unknown(false),
    }),
  ),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { idResidence?: string; before?: Date; limit?: number };
    let idResidence = q.idResidence;
    if (!req.user!.roles.includes("super_admin")) {
      const admin = await loadActiveAdmin(req.user!.sub);
      if (!admin.idResidence) throw new AppError(403, "Aucune résidence attribuée");
      idResidence = String(admin.idResidence);
    }
    res.status(200).json({ ok: true, entries: await listAudit({ idResidence, before: q.before, limit: q.limit }) });
  }),
);
