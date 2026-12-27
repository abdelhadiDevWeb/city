import { Router } from "express";
import Joi from "joi";

import * as admins from "../controllers/admin.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { ADMIN_ROLES } from "../models/Admin";
import { objectId, paramsOnly, telephone, withId } from "./schemas";

const name = Joi.string().trim().min(1).max(60);
const location = Joi.string().trim().min(1).max(80);
// Optional: left empty, the server generates a one-time password and returns it once.
const password = Joi.string().min(8).max(128);

// An admin is attached to a residence, a sub_admin to a building; never both.
const createAdminSchema = Joi.object({
  body: Joi.object({
    prenom: name.required(),
    nom: name.required(),
    email: Joi.string().trim().lowercase().email().max(254).required(),
    telephone: telephone.required(),
    wilaya: location.required(),
    daira: location.required(),
    baladia: location.required(),
    role: Joi.string().valid(...ADMIN_ROLES).required(),
    idResidence: Joi.when("role", { is: "admin", then: objectId.required(), otherwise: Joi.forbidden() }),
    idBatiment: Joi.when("role", { is: "sub_admin", then: objectId.required(), otherwise: Joi.forbidden() }),
    password: password.allow("").optional(),
  }).required(),
});

const updateAdminSchema = withId(
  Joi.object({
    prenom: name,
    nom: name,
    email: Joi.string().trim().lowercase().email().max(254),
    telephone,
    wilaya: location,
    daira: location,
    baladia: location,
    password: password.allow(""),
  }).min(1),
);

export const adminRouter = Router();

adminRouter.use(requireAuth, csrfProtection);

adminRouter.post("/", requireRole("super_admin", "admin"), validate(createAdminSchema), admins.create);
adminRouter.put("/:id", requireRole("super_admin", "admin"), validate(updateAdminSchema), admins.update);
adminRouter.delete("/:id", requireRole("super_admin", "admin"), validate(paramsOnly), admins.remove);
adminRouter.post("/:id/reassign", requireRole("super_admin"), validate(withId(Joi.object({ idResidence: objectId.required() }))), admins.reassign);
adminRouter.post("/:id/reset-password", requireRole("super_admin", "admin"), validate(paramsOnly), admins.resetPassword);
