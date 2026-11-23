import express, { Router } from "express";
import Joi from "joi";
import * as documents from "../controllers/documents.controller";
import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { MAX_FILE_BYTES } from "../services/documents.service";
import { dateText, money, optionalText, paramsOnly, withBody, withId } from "./schemas";

const fields = {
  nom: Joi.string().trim().min(1).max(200),
  objet: optionalText(500),
  prestataire: optionalText(200),
  debut: dateText.allow("").optional(),
  fin: dateText.allow("").optional(),
  montantAnnuel: money,
  categorie: optionalText(100),
};

const createSchema = withBody(
  Joi.object({
    ...fields,
    typeDoc: Joi.string().valid("contrat", "document").required(),
    nom: fields.nom.required(),
  }),
);

const updateSchema = withId(Joi.object(fields).min(1));

export const documentsRouter = Router();

documentsRouter.use(requireAuth, requireRole("admin", "sub_admin"), csrfProtection);

documentsRouter.get("/", documents.getDocuments);
documentsRouter.post("/", validate(createSchema), documents.createDocument);
documentsRouter.put("/:id", validate(updateSchema), documents.updateDocument);
documentsRouter.delete("/:id", validate(paramsOnly), documents.deleteDocument);

// The global JSON parser ignores octet-stream bodies, so this route reads the raw file itself.
documentsRouter.put(
  "/:id/fichier",
  validate(paramsOnly),
  express.raw({ type: "application/octet-stream", limit: MAX_FILE_BYTES }),
  documents.uploadFile,
);
documentsRouter.get("/:id/fichier", validate(paramsOnly), documents.downloadFile);
