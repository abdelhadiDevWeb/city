import { Router } from "express";
import Joi from "joi";
import * as annonces from "../controllers/annonces.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { objectId, optionalText, paramsOnly, withBody, withId } from "./schemas";

const NIVEAUX = ["critique", "attention", "info"];
const canaux = Joi.array().items(Joi.string().trim().min(1).max(40)).max(10);
const titre = Joi.string().trim().min(1).max(200);
const contenu = Joi.string().trim().min(1).max(5000);
const idBatiment = objectId.allow(null, "").optional();

const createAnnonceSchema = withBody(
  Joi.object({
    titre: titre.required(),
    contenu: contenu.required(),
    audience: optionalText(120),
    canaux,
    epinglee: Joi.boolean(),
    isAlerte: Joi.boolean(),
    niveauAlerte: Joi.string().valid(...NIVEAUX),
    idBatiment,
  }),
);

const updateAnnonceSchema = withId(
  Joi.object({
    titre,
    contenu,
    audience: optionalText(120),
    canaux,
    epinglee: Joi.boolean(),
    isAlerte: Joi.boolean(),
    niveauAlerte: Joi.string().valid(...NIVEAUX),
  }).min(1),
);

const createAlerteSchema = withBody(
  Joi.object({
    titre: titre.required(),
    detail: contenu.required(),
    niveau: Joi.string().valid(...NIVEAUX),
    audience: optionalText(120),
    canaux,
    idBatiment,
  }),
);

const updateAlerteSchema = withId(
  Joi.object({
    titre,
    detail: contenu,
    niveau: Joi.string().valid(...NIVEAUX),
    audience: optionalText(120),
    canaux,
  }).min(1),
);

export const annoncesRouter = Router();

annoncesRouter.use(requireAuth, csrfProtection);

annoncesRouter.get("/", requireRole("admin", "sub_admin", "resident"), annonces.getAnnonces);
annoncesRouter.post("/", requireRole("admin", "sub_admin"), validate(createAnnonceSchema), annonces.createAnnonce);
annoncesRouter.post("/alertes", requireRole("admin", "sub_admin"), validate(createAlerteSchema), annonces.createAlerte);
annoncesRouter.put("/alertes/:id", requireRole("admin", "sub_admin"), validate(updateAlerteSchema), annonces.updateAlerte);
annoncesRouter.put("/:id", requireRole("admin", "sub_admin"), validate(updateAnnonceSchema), annonces.updateAnnonce);
annoncesRouter.delete("/:id", requireRole("admin", "sub_admin"), validate(paramsOnly), annonces.deleteAnnonce);
annoncesRouter.post("/:id/renvoyer", requireRole("admin", "sub_admin"), validate(paramsOnly), annonces.renvoyerAnnonce);
