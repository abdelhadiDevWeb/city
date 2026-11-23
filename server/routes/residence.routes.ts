import { Router } from "express";
import Joi from "joi";

import * as residences from "../controllers/residence.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";

const objectId = Joi.string().hex().length(24);

const idParams = Joi.object({ id: objectId.required() }).required();

const createResidenceSchema = Joi.object({
  body: Joi.object({
    nom: Joi.string().trim().min(2).max(120).required(),
    localisation: Joi.string().trim().min(2).max(200).required(),
    maxBatiments: Joi.number().integer().min(1).max(1000).default(5),
    maxResidents: Joi.number().integer().min(1).max(10000).default(100),
  }).required(),
});

const updateResidenceSchema = Joi.object({
  params: idParams,
  body: Joi.object({
    nom: Joi.string().trim().min(2).max(120).optional(),
    localisation: Joi.string().trim().min(2).max(200).optional(),
    maxBatiments: Joi.number().integer().min(1).max(1000).optional(),
    maxResidents: Joi.number().integer().min(1).max(10000).optional(),
  }).required(),
});

const createBatimentSchema = Joi.object({
  params: idParams,
  body: Joi.object({
    nom: Joi.string().trim().min(1).max(60).required(),
    etages: Joi.number().integer().min(0).max(200).required(),
    maxAppartements: Joi.number().integer().min(1).max(2000).optional(),
  }).required(),
});

const batimentParams = Joi.object({ id: objectId.required(), batimentId: objectId.required() }).required();

const updateBatimentSchema = Joi.object({
  params: batimentParams,
  body: Joi.object({
    nom: Joi.string().trim().min(1).max(60),
    etages: Joi.number().integer().min(0).max(200),
    maxAppartements: Joi.number().integer().min(1).max(2000),
  }).min(1).required(),
});

export const residenceRouter = Router();

residenceRouter.use(requireAuth, csrfProtection);

residenceRouter.get("/", requireRole("super_admin"), residences.list);
residenceRouter.post("/", requireRole("super_admin"), validate(createResidenceSchema), residences.create);
residenceRouter.get("/:id", requireRole("super_admin", "admin"), validate(Joi.object({ params: idParams })), residences.details);
residenceRouter.put("/:id", requireRole("super_admin", "admin"), validate(updateResidenceSchema), residences.update);
residenceRouter.delete("/:id", requireRole("super_admin"), validate(Joi.object({ params: idParams })), residences.remove);

residenceRouter.post("/:id/batiments", requireRole("super_admin", "admin"), validate(createBatimentSchema), residences.createBatiment);
residenceRouter.put("/:id/batiments/:batimentId", requireRole("super_admin", "admin"), validate(updateBatimentSchema), residences.updateBatiment);
residenceRouter.delete("/:id/batiments/:batimentId", requireRole("super_admin", "admin"), validate(Joi.object({ params: batimentParams })), residences.removeBatiment);
