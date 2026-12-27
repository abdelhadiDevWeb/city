import { Router } from "express";
import Joi from "joi";
import * as personnel from "../controllers/personnel.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { dateText, objectId, paramsOnly, telephone, withBody, withId } from "./schemas";

const STAFF_STATUTS = ["En service", "Repos", "Congé"];
const TACHE_STATUTS = ["À faire", "En cours", "Terminée"];

const staff = {
  nom: Joi.string().trim().min(1).max(120),
  poste: Joi.string().trim().min(1).max(120),
  statut: Joi.string().valid(...STAFF_STATUTS),
  telephone: telephone.allow(""),
  horaire: Joi.string().trim().allow("").max(60),
};

const tache = {
  titre: Joi.string().trim().min(1).max(200),
  assigneA: Joi.string().trim().allow("").max(120),
  idPersonnel: objectId.allow(null, ""),
  lieu: Joi.string().trim().min(1).max(200),
  echeance: dateText.min(1),
  urgente: Joi.boolean(),
  statut: Joi.string().valid(...TACHE_STATUTS),
};

export const personnelRouter = Router();

personnelRouter.use(requireAuth, requireRole("super_admin", "admin", "sub_admin"), csrfProtection);

personnelRouter.get("/", personnel.getPersonnel);

personnelRouter.post("/", validate(withBody(Joi.object({ ...staff, nom: staff.nom.required(), poste: staff.poste.required(), telephone: telephone.required(), horaire: Joi.string().trim().min(1).max(60).required() }))), personnel.createPersonnel);
personnelRouter.put("/:id", validate(withId(Joi.object(staff).min(1))), personnel.updatePersonnel);
personnelRouter.delete("/:id", validate(paramsOnly), personnel.deletePersonnel);

personnelRouter.post(
  "/taches",
  validate(withBody(Joi.object({ ...tache, titre: tache.titre.required(), lieu: tache.lieu.required(), echeance: tache.echeance.required(), idIncident: objectId.allow(null, "") }))),
  personnel.createTache,
);
personnelRouter.patch("/taches/:id/statut", validate(withId(Joi.object({ statut: tache.statut.required() }))), personnel.updateTacheStatut);
personnelRouter.put("/taches/:id", validate(withId(Joi.object(tache).min(1))), personnel.updateTache);
personnelRouter.delete("/taches/:id", validate(paramsOnly), personnel.deleteTache);
