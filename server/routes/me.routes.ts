import { Router } from "express";
import Joi from "joi";
import mongoose from "mongoose";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { changePasswordLimiter } from "../middleware/rateLimiters";
import { validate } from "../middleware/validate";
import { Abonnement } from "../models/Abonnement";
import { AbonnementUser } from "../models/AbonnementUser";
import { Admin, type AdminDocument } from "../models/Admin";
import { User } from "../models/User";
import { accountTypeFromRoles, findAccountById, isLoginEmailTaken, publicAccount } from "../services/account.service";
import { assertActive } from "../services/auth.service";
import { chargesForResident } from "../services/finances.service";
import { comptesPourResident } from "../services/comptes.service";
import { incidentsOfResident, reportIncidentAsResident } from "../services/maintenance.service";
import { IMAGE_PATH } from "../services/postImages.service";
import { AppError, asyncHandler } from "../utils/AppError";
import { optionalText, periode, telephone } from "./schemas";
import { trustedFilter } from "../utils/mongo";

const DAY = 86_400_000;
export const RENEWAL_WARNING_DAYS = 15;

// The paid subscription that keeps an admin (or a sub-admin, through their residence's admin) active.
async function currentSubscription(admin: AdminDocument) {
  const payerId =
    admin.role === "admin" ? admin._id : (await Admin.findOne({ role: "admin", idResidence: admin.idResidence }, { _id: 1 }))?._id;
  if (!payerId) return null;
  const now = new Date();
  const sub = await AbonnementUser.findOne(
    trustedFilter({ idAdmin: payerId, statutPaiement: true, debut: { $lte: now }, fin: { $gt: now } }),
  ).sort({ fin: -1 });
  if (!sub) return null;
  // Any already-paid subscription starting after this one means renewal is taken care of.
  const [next, plan] = await Promise.all([
    AbonnementUser.exists(trustedFilter({ idAdmin: payerId, statutPaiement: true, debut: { $gte: sub.fin } })),
    Abonnement.findById(sub.idAbonnement),
  ]);
  const joursRestants = Math.max(0, Math.ceil((sub.fin.getTime() - now.getTime()) / DAY));
  return {
    nom: plan?.nom ?? null,
    debut: sub.debut,
    fin: sub.fin,
    joursRestants,
    renouvele: Boolean(next),
    alerte: !next && joursRestants <= RENEWAL_WARNING_DAYS,
    payeParAdmin: admin.role === "sub_admin",
  };
}

export const meRouter = Router();

meRouter.use(requireAuth, csrfProtection);

meRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const account = await findAccountById(accountTypeFromRoles(req.user!.roles), req.user!.sub);
    if (!account) throw new AppError(401, "Invalid token");
    const [, abonnement, publicJson] = await Promise.all([
      assertActive(account),
      account.type === "Admin" ? currentSubscription(account.doc) : undefined,
      publicAccount(account),
    ]);
    res.status(200).json({ ok: true, account: publicJson, ...(abonnement !== undefined ? { abonnement } : {}) });
  }),
);

// Residents edit their own contact details. Name and flat are managed by the syndic.
meRouter.put(
  "/",
  requireRole("resident"),
  changePasswordLimiter,
  validate(
    Joi.object({
      body: Joi.object({
        telephone,
        email: Joi.string().trim().lowercase().email().max(254),
        // Needed to change the email, which is what the person signs in with.
        motDePasse: Joi.string().max(128),
      })
        .or("telephone", "email")
        .required(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user!.sub).select("+motDePasseHash");
    if (!user) throw new AppError(404, "Compte introuvable");
    const { telephone: tel, email, motDePasse } = req.body as { telephone?: string; email?: string; motDePasse?: string };
    if (email && email !== user.email) {
      if (!motDePasse) throw new AppError(400, "Pour changer votre email, entrez votre mot de passe actuel.");
      if (!user.motDePasseHash || !(await Bun.password.verify(motDePasse, user.motDePasseHash))) throw new AppError(400, "Mot de passe actuel incorrect");
      if (await isLoginEmailTaken(email)) throw new AppError(409, "Cet email est déjà utilisé");
      user.email = email;
    }
    if (tel !== undefined) user.telephone = tel;
    await user.save();
    const account = await findAccountById("User", req.user!.sub);
    res.status(200).json({ ok: true, account: await publicAccount(account!) });
  }),
);

meRouter.get(
  "/charges",
  requireRole("resident"),
  asyncHandler(async (req, res) => {
    res.status(200).json({ ok: true, ...(await chargesForResident(req.user!.sub)) });
  }),
);

meRouter.get(
  "/comptes",
  requireRole("resident"),
  validate(Joi.object({ query: Joi.object({ periode }).unknown(true) })),
  asyncHandler(async (req, res) => {
    res.status(200).json({ ok: true, ...(await comptesPourResident(req.user!.sub, req.query.periode as string | undefined)) });
  }),
);

meRouter.get(
  "/incidents",
  requireRole("resident"),
  asyncHandler(async (req, res) => {
    res.status(200).json({ ok: true, incidents: await incidentsOfResident(req.user!.sub) });
  }),
);

meRouter.post(
  "/incidents",
  requireRole("resident"),
  validate(
    Joi.object({
      body: Joi.object({
        titre: Joi.string().trim().min(3).max(200).required(),
        description: optionalText(2000),
        lieu: optionalText(200),
        priorite: Joi.string().valid("Haute", "Moyenne", "Basse"),
        // Uploaded first through PUT /posts/images.
        photoUrl: Joi.string().pattern(IMAGE_PATH).allow(""),
        partiesCommunes: Joi.boolean(),
      }).required(),
    }),
  ),
  asyncHandler(async (req, res) => {
    res.status(201).json({ ok: true, incident: await reportIncidentAsResident(req.user!.sub, req.body) });
  }),
);
