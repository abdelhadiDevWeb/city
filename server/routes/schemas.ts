import Joi from "joi";

// Building blocks shared by every route's validation schema.
export const objectId = Joi.string().hex().length(24);
export const idParams = Joi.object({ id: objectId.required() }).required();
export const paramsOnly = Joi.object({ params: idParams });

export const text = (max: number) => Joi.string().trim().max(max);
export const requiredText = (max: number) => Joi.string().trim().min(1).max(max).required();
export const optionalText = (max: number) => Joi.string().trim().allow("").max(max).optional();

export const money = Joi.number().min(0).max(1_000_000_000).precision(2);
export const telephone = Joi.string().trim().pattern(/^\+?[0-9]{8,15}$/).messages({
  "string.pattern.base": "Le téléphone doit contenir 8 à 15 chiffres (+ facultatif)",
});
// Calendar month, e.g. "2026-11".
export const periode = Joi.string().pattern(/^\d{4}-(0[1-9]|1[0-2])$/).messages({
  "string.pattern.base": "La période doit être au format AAAA-MM",
});
// Dates arrive either as ISO (yyyy-mm-dd) from date inputs or as free text in older screens.
export const dateText = Joi.string().trim().max(40);

// Super Admin calls name the residence they act on; staff calls ignore it.
export const residenceQuery = Joi.object({ idResidence: objectId.optional() }).unknown(true);

// Validates `{ params: { id } , body }` for update routes.
export function withId(body: Joi.ObjectSchema) {
  return Joi.object({ params: idParams, body: body.required() });
}

export function withBody(body: Joi.ObjectSchema) {
  return Joi.object({ body: body.required() });
}

export const personName = Joi.string().trim().min(1).max(60);

export const newResidentBody = Joi.object({
  prenom: personName.required(),
  nom: personName.required(),
  email: Joi.string().trim().lowercase().email().max(254).required(),
  telephone: telephone.required(),
  nin: Joi.string().trim().allow("", null).max(30).optional(),
  idBatiment: objectId.required(),
  etage: Joi.number().integer().min(0).max(200).required(),
  appartement: Joi.string().trim().min(1).max(20).required(),
  // Optional: left empty, a one-time password is generated and returned once.
  password: Joi.string().min(8).max(128).allow("").optional(),
}).required();
