import { Router, type Request } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { MAJORITES } from "../models/Assemblee";
import { audit } from "../services/audit.service";
import * as ag from "../services/assemblees.service";
import { assertResidenceWriter, staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";
import { idParams, objectId, optionalText, paramsOnly } from "./schemas";

const session = {
  titre: Joi.string().trim().min(1).max(200),
  type: Joi.string().valid("AGO", "AGE"),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/),
  heure: Joi.string().pattern(/^\d{2}:\d{2}$/),
  lieu: optionalText(200),
  quorumTantiemes: Joi.number().integer().min(0).max(100000),
  quorumTotal: Joi.number().integer().min(1).max(100000),
  presidentsSeance: optionalText(200),
  scrutateurs: optionalText(200),
  secretaire: optionalText(200),
  statut: Joi.string().valid("Convoquée", "En cours", "Clôturée"),
  ordreDuJour: Joi.array().items(Joi.string().trim().min(1).max(300)).max(50),
};

const resolutionParams = Joi.object({ id: objectId.required(), resolutionId: objectId.required() }).required();

async function writer(req: Request) {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  return scope;
}

export const assembleesRouter = Router();

assembleesRouter.use(requireAuth, requireRole("super_admin", "admin", "sub_admin"), csrfProtection);

assembleesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const scope = await staffScope(req);
    res.status(200).json({ ok: true, ...(await ag.listAssemblees(scope.idResidence)) });
  }),
);

assembleesRouter.post(
  "/",
  validate(Joi.object({ body: Joi.object({ ...session, titre: session.titre.required(), type: session.type.required(), date: session.date.required() }).required() })),
  asyncHandler(async (req, res) => {
    const scope = await writer(req);
    const created = await ag.createAssemblee(scope.idResidence, req.body);
    await audit(req, { action: "ag.create", targetType: "Assemblee", targetId: created.id, idResidence: scope.idResidence, summary: `${created.type} convoquée le ${created.date} : ${created.titre}` });
    res.status(201).json({ ok: true, session: created });
  }),
);

assembleesRouter.put(
  "/:id",
  validate(Joi.object({ params: idParams, body: Joi.object(session).min(1).required() })),
  asyncHandler(async (req, res) => {
    const scope = await writer(req);
    const updated = await ag.updateAssemblee(scope.idResidence, req.params.id as string, req.body);
    if (req.body.statut === "Clôturée") {
      await audit(req, { action: "ag.close", targetType: "Assemblee", targetId: updated.id, idResidence: scope.idResidence, summary: `Assemblée clôturée : ${updated.titre}` });
    }
    res.status(200).json({ ok: true, session: updated });
  }),
);

assembleesRouter.delete(
  "/:id",
  validate(paramsOnly),
  asyncHandler(async (req, res) => {
    const scope = await writer(req);
    await ag.deleteAssemblee(scope.idResidence, req.params.id as string);
    res.status(200).json({ ok: true });
  }),
);

assembleesRouter.post(
  "/:id/resolutions",
  validate(
    Joi.object({
      params: idParams,
      body: Joi.object({
        titre: Joi.string().trim().min(1).max(200).required(),
        description: optionalText(3000),
        majoriteRequise: Joi.string().valid(...MAJORITES).required(),
      }).required(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const scope = await writer(req);
    res.status(201).json({ ok: true, resolution: await ag.addResolution(scope.idResidence, req.params.id as string, req.body) });
  }),
);

assembleesRouter.post(
  "/:id/resolutions/:resolutionId/votes",
  validate(
    Joi.object({
      params: resolutionParams,
      body: Joi.object({
        choix: Joi.string().valid("pour", "contre", "abstention").required(),
        tantiemes: Joi.number().integer().min(1).max(100000).required(),
        idAppartement: objectId.allow(null, "").optional(),
      }).required(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const scope = await writer(req);
    const resolution = await ag.recordVote(scope.idResidence, req.params.id as string, req.params.resolutionId as string, req.body);
    await audit(req, {
      action: "ag.vote",
      targetType: "Assemblee",
      targetId: req.params.id as string,
      idResidence: scope.idResidence,
      summary: `Vote « ${req.body.choix} » (${req.body.tantiemes} tantièmes) — résolution n°${resolution.numero}`,
    });
    res.status(201).json({ ok: true, resolution });
  }),
);

assembleesRouter.post(
  "/:id/resolutions/:resolutionId/cloture",
  validate(Joi.object({ params: resolutionParams })),
  asyncHandler(async (req, res) => {
    const scope = await writer(req);
    res.status(200).json({ ok: true, resolution: await ag.closeResolution(scope.idResidence, req.params.id as string, req.params.resolutionId as string) });
  }),
);
