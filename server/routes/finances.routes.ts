import { Router } from "express";
import Joi from "joi";
import * as finances from "../controllers/finances.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { money, objectId, optionalText, paramsOnly, periode, requiredText, telephone, withBody, withId } from "./schemas";

const DEPENSE_STATUTS = ["Payée", "À payer", "En retard", "En attente"];

const jour = Joi.string().pattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const listePaiementsSchema = Joi.object({
  query: Joi.object({
    idResidence: objectId.optional(),
    page: Joi.number().integer().min(0).max(100_000).default(0),
    limite: Joi.number().integer().min(1).max(2000).default(25),
    recherche: Joi.string().trim().allow("").max(100),
    mode: Joi.string().valid("carte", "autre"),
    debut: jour,
    fin: jour,
  }).required(),
});

const encaisserSchema = withId(
  Joi.object({
    modePaiement: optionalText(100),
    reference: optionalText(100),
  }),
);

const paiementSchema = withBody(
  Joi.object({
    logement: requiredText(120),
    resident: requiredText(120),
    telephone: telephone.allow("").optional(),
    montant: money.greater(0).required(),
    modePaiement: requiredText(100),
    reference: optionalText(100),
    idAppartement: objectId.optional(),
  }),
);

const reglementSchema = withBody(
  Joi.object({
    idCharges: Joi.array().items(objectId).min(1).max(120).unique().required(),
    montant: money.greater(0).required(),
    modePaiement: requiredText(100),
    reference: optionalText(100),
  }),
);

const depenseFields = {
  categorie: Joi.string().trim().min(1).max(100),
  fournisseur: Joi.string().trim().min(1).max(150),
  service: optionalText(150),
  description: optionalText(1000),
  montant: money.greater(0),
  statut: Joi.string().valid(...DEPENSE_STATUTS),
  echeance: optionalText(40),
  periode: optionalText(60),
  date: optionalText(40),
};

const createDepenseSchema = withBody(
  Joi.object({
    ...depenseFields,
    categorie: depenseFields.categorie.required(),
    fournisseur: depenseFields.fournisseur.required(),
    montant: depenseFields.montant.required(),
    statut: depenseFields.statut.default("À payer"),
    typeDepense: Joi.string().valid("depense", "facture").default("depense"),
  }),
);

const updateDepenseSchema = withId(Joi.object(depenseFields).min(1));

const updateChargeSchema = withId(
  Joi.object({
    totalDu: money,
    montant: money,
    statut: Joi.string().valid("impaye", "paye", "Payée", "À payer", "En retard"),
    logement: Joi.string().trim().min(1).max(120),
    resident: Joi.string().trim().min(1).max(120),
    telephone: telephone.allow(""),
  }).min(1),
);

const genererSchema = withBody(Joi.object({ periode: periode.required() }));

export const financesRouter = Router();

financesRouter.use(requireAuth, requireRole("super_admin", "admin", "sub_admin"), csrfProtection);

financesRouter.get("/", finances.getFinances);
financesRouter.get("/paiements", validate(listePaiementsSchema), finances.listPaiements);
financesRouter.post("/encaisser/:id", validate(encaisserSchema), finances.encaisser);
financesRouter.post("/paiements", validate(paiementSchema), finances.createPaiement);
financesRouter.post("/reglements", validate(reglementSchema), finances.reglerDettes);
financesRouter.post("/depenses", validate(createDepenseSchema), finances.createDepense);
financesRouter.put("/depenses/:id", validate(updateDepenseSchema), finances.updateDepense);
financesRouter.delete("/depenses/:id", validate(paramsOnly), finances.deleteDepense);

financesRouter.put("/charges/:id", validate(updateChargeSchema), finances.updateCharge);
financesRouter.delete("/charges/:id", validate(paramsOnly), finances.deleteCharge);

financesRouter.post("/factures/:id/payer", validate(paramsOnly), finances.payerFacture);
financesRouter.post("/generer", validate(genererSchema), finances.genererCharges);
