import { Router } from "express";
import Joi from "joi";

import * as residents from "../controllers/resident.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { newResidentBody, objectId, paramsOnly, personName as name, telephone, withId } from "./schemas";

const createResidentSchema = Joi.object({ body: newResidentBody });

// From a spreadsheet, a few rows at a time (each account takes a slow password hash).
// The rows are checked one by one in the controller: a wrong one must not refuse the others.
const importSchema = Joi.object({ body: Joi.object({ residents: Joi.array().items(Joi.object().unknown(true)).min(1).max(20).required() }).required() });

const updateResidentSchema = withId(
  Joi.object({
    prenom: name,
    nom: name,
    email: Joi.string().trim().lowercase().email().max(254),
    telephone,
    nin: Joi.string().trim().allow("", null).max(30),
    idBatiment: objectId,
    etage: Joi.number().integer().min(0).max(200),
    appartement: Joi.string().trim().min(1).max(20),
  }).min(1),
);

export const residentRouter = Router();

residentRouter.use(requireAuth, requireRole("super_admin", "admin", "sub_admin"), csrfProtection);

residentRouter.get("/", validate(Joi.object({ query: Joi.object({ idResidence: objectId.optional() }).unknown(true) })), residents.list);
residentRouter.post("/", validate(createResidentSchema), residents.create);
residentRouter.post("/import", validate(importSchema), residents.importMany);
residentRouter.put("/:id", validate(updateResidentSchema), residents.update);
residentRouter.delete("/:id", validate(paramsOnly), residents.remove);
residentRouter.post("/:id/reset-password", validate(paramsOnly), residents.resetPassword);
