import { Router } from "express";
import Joi from "joi";
import * as config from "../controllers/config.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { money, optionalText } from "./schemas";

// Config items use short string ids ("c_1700000000000"), not ObjectIds.
const itemParams = Joi.object({ id: Joi.string().pattern(/^[\w-]{1,40}$/).required() }).required();
const nom = Joi.string().trim().min(1).max(120);
const paramsOnly = Joi.object({ params: itemParams });
const add = (body: Record<string, Joi.Schema>) => Joi.object({ body: Joi.object(body).required() });
const update = (body: Record<string, Joi.Schema>) => Joi.object({ params: itemParams, body: Joi.object(body).min(1).required() });

const charge = { nom, montantMensuel: money, appliqueA: Joi.string().trim().min(1).max(120), actif: Joi.boolean() };
const incident = { nom, delaiIntervention: optionalText(60), prestataire: optionalText(150), actif: Joi.boolean() };
const paiement = { nom, frais: optionalText(60), actif: Joi.boolean() };

export const configRouter = Router();

configRouter.use(requireAuth, requireRole("admin", "sub_admin"), csrfProtection);

configRouter.get("/", config.getConfig);

configRouter.put(
  "/automatisation",
  validate(
    add({
      chargesAuto: Joi.boolean().required(),
      jourCharges: Joi.number().integer().min(1).max(28).required(),
      rappelAuto: Joi.boolean().required(),
      rappelJours: Joi.number().integer().min(1).max(90).required(),
      comptesVisibles: Joi.boolean().required(),
    }),
  ),
  config.updateAutomatisation,
);

// Charges
configRouter.post("/charges", validate(add({ ...charge, nom: nom.required(), montantMensuel: money.required(), appliqueA: charge.appliqueA.default("Tous les logements") })), config.addChargeType);
configRouter.patch("/charges/:id/toggle", validate(paramsOnly), config.toggleChargeType);
configRouter.put("/charges/:id", validate(update(charge)), config.updateChargeType);
configRouter.delete("/charges/:id", validate(paramsOnly), config.deleteChargeType);

// Incidents
configRouter.post("/incidents", validate(add({ ...incident, nom: nom.required() })), config.addIncidentType);
configRouter.patch("/incidents/:id/toggle", validate(paramsOnly), config.toggleIncidentType);
configRouter.put("/incidents/:id", validate(update(incident)), config.updateIncidentType);
configRouter.delete("/incidents/:id", validate(paramsOnly), config.deleteIncidentType);

// Modes de paiement
configRouter.post("/paiements", validate(add({ ...paiement, nom: nom.required() })), config.addPaymentMode);
configRouter.patch("/paiements/:id/toggle", validate(paramsOnly), config.togglePaymentMode);
configRouter.put("/paiements/:id", validate(update(paiement)), config.updatePaymentMode);
configRouter.delete("/paiements/:id", validate(paramsOnly), config.deletePaymentMode);
