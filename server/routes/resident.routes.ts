import { Router } from "express";
import Joi from "joi";

import * as residents from "../controllers/resident.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { objectId, paramsOnly, telephone, withId } from "./schemas";

const name = Joi.string().trim().min(1).max(60);

const createResidentSchema = Joi.object({
  body: Joi.object({
    prenom: name.required(),
    nom: name.required(),
    email: Joi.string().trim().lowercase().email().max(254).required(),
    telephone: telephone.required(),
    nin: Joi.string().trim().allow("", null).max(30).optional(),
    idBatiment: objectId.required(),
    etage: Joi.number().integer().min(0).max(200).required(),
    appartement: Joi.string().trim().min(1).max(20).required(),
    // Optional: left empty, a one-time password is generated and returned once.
    password: Joi.string().min(8).max(128).allow("").optional(),
  }).required(),
});

const updateResidentSchema = withId(
  Joi.object({
    prenom: name,
    nom: name,
    email: Joi.string().trim().lowercase().email().max(254),
    telephone,
  }).min(1),
);

export const residentRouter = Router();

residentRouter.use(requireAuth, requireRole("super_admin", "admin", "sub_admin"), csrfProtection);

residentRouter.get("/", validate(Joi.object({ query: Joi.object({ idResidence: objectId.optional() }).unknown(true) })), residents.list);
residentRouter.post("/", validate(createResidentSchema), residents.create);
residentRouter.put("/:id", validate(updateResidentSchema), residents.update);
residentRouter.delete("/:id", validate(paramsOnly), residents.remove);
residentRouter.post("/:id/reset-password", validate(paramsOnly), residents.resetPassword);
