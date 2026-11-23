import type { RequestHandler } from "express";
import type Joi from "joi";

const PARTS = ["body", "query", "params"] as const;

export function validate(schema: Joi.ObjectSchema): RequestHandler {
  // Only the parts the schema describes are validated and replaced (unknown keys stripped).
  // Parts it doesn't mention are left as they are: stripping them wholesale would wipe
  // `req.params` or the Super Admin's `?idResidence=` on body-only schemas.
  const described = new Set(PARTS.filter((part) => schema.describe().keys?.[part] !== undefined));

  return (req, res, next) => {
    const { error, value } = schema.validate(
      { body: req.body, query: req.query, params: req.params, headers: req.headers },
      { abortEarly: false, allowUnknown: true, stripUnknown: true }
    );

    if (error) {
      return res.status(400).json({
        ok: false,
        message: "Validation error",
        details: error.details.map((d) => d.message),
      });
    }

    if (described.has("body")) req.body = value.body;
    if (described.has("query")) req.query = value.query;
    if (described.has("params")) req.params = value.params;
    return next();
  };
}
