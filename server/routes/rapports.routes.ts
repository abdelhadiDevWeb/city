import { Router } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { buildRapport, RAPPORT_TYPES, toCsv, type RapportType } from "../services/rapports.service";
import { staffScope } from "../services/scope.service";
import { AppError, asyncHandler } from "../utils/AppError";
import { objectId } from "./schemas";

export const rapportsRouter = Router();

// GET only (downloads), so no CSRF check is needed.
rapportsRouter.get(
  "/:type",
  requireAuth,
  requireRole("super_admin", "admin", "sub_admin"),
  validate(
    Joi.object({
      params: Joi.object({ type: Joi.string().valid(...RAPPORT_TYPES).required() }).required(),
      query: Joi.object({
        idResidence: objectId.optional(),
        from: Joi.date().iso().optional(),
        to: Joi.date().iso().optional(),
        format: Joi.string().valid("csv", "json").default("csv"),
      }),
    }),
  ),
  asyncHandler(async (req, res) => {
    const scope = await staffScope(req);
    const q = req.query as unknown as { from?: Date; to?: Date; format: "csv" | "json" };
    const type = req.params.type as RapportType;
    const rows = await buildRapport(scope, type, { from: q.from, to: q.to });
    if (q.format === "json") return res.status(200).json({ ok: true, rows });
    if (rows.length === 0) throw new AppError(404, "Aucune donnée à exporter pour cette période.");

    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="rapport-${type}-${stamp}.csv"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).send(toCsv(rows));
  }),
);
