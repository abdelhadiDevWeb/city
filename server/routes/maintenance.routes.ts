import { Router } from "express";
import Joi from "joi";
import * as maintenance from "../controllers/maintenance.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { IMAGE_PATH } from "../services/postImages.service";
import { money, objectId, optionalText, paramsOnly, withBody, withId } from "./schemas";

const PRIORITES = ["Haute", "Moyenne", "Basse"];
const STATUTS = ["Nouveau", "En cours", "Résolu", "Planifié"];
// Photos are links (http/https); embedded images would not fit the request size limit anyway.
// A link, or the photo a resident attached to their report (kept as is when staff edit it).
const photoUrl = Joi.alternatives()
  .try(Joi.string().pattern(IMAGE_PATH), Joi.string().trim().uri({ scheme: ["http", "https"] }).max(2048))
  .allow("");

const fields = {
  titre: Joi.string().trim().min(1).max(200),
  description: optionalText(2000),
  lieu: Joi.string().trim().min(1).max(200),
  priorite: Joi.string().valid(...PRIORITES),
  prestataire: optionalText(150),
  statut: Joi.string().valid(...STATUTS),
  cout: money,
  // Whether the repair cost is already paid, or still owed to the supplier.
  coutPaye: Joi.boolean(),
  photoUrl,
};

const createSchema = withBody(
  Joi.object({
    ...fields,
    titre: fields.titre.required(),
    lieu: fields.lieu.required(),
    priorite: fields.priorite.required(),
    signalePar: Joi.string().trim().min(1).max(120).required(),
    isPanneEquipement: Joi.boolean().default(false),
    equipement: optionalText(150),
    clotureLe: optionalText(40),
    idBatiment: objectId.allow(null, "").optional(),
  }),
);

const statutSchema = withId(Joi.object({ statut: fields.statut.required() }));
const updateSchema = withId(Joi.object(fields).min(1));

export const maintenanceRouter = Router();

maintenanceRouter.use(requireAuth, requireRole("admin", "sub_admin"), csrfProtection);

maintenanceRouter.get("/", maintenance.getMaintenance);
maintenanceRouter.post("/incidents", validate(createSchema), maintenance.createIncident);
maintenanceRouter.patch("/incidents/:id/statut", validate(statutSchema), maintenance.updateStatut);
maintenanceRouter.put("/incidents/:id", validate(updateSchema), maintenance.updateIncident);
maintenanceRouter.delete("/incidents/:id", validate(paramsOnly), maintenance.deleteIncident);
