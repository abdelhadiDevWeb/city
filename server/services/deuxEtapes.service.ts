import crypto from "node:crypto";
import { SuperAdmin } from "../models/SuperAdmin";
import { AppError } from "../utils/AppError";
import { trustedFilter } from "../utils/mongo";
import { adresseTotp, nouveauSecret, pasDuCode } from "../utils/totp";
import { hashToken } from "./token.service";

// Second step at sign-in for Super Admins, who can see every residence: after the password, a
// six-digit code from an app on their phone, or one of eight backup codes.
export const CODE_INCORRECT = "Code incorrect ou déjà utilisé.";
const NB_CODES_SECOURS = 8;
const CHAMPS = "+motDePasseHash +deuxEtapesSecret +deuxEtapesDernierPas +deuxEtapesSecours";

const normaliser = (code: string) => code.replace(/[\s-]/g, "").toLowerCase();

async function charger(id: string, motDePasse?: string) {
  const compte = await SuperAdmin.findById(id).select(CHAMPS);
  if (!compte) throw new AppError(401, "Invalid token");
  if (motDePasse !== undefined && !(await Bun.password.verify(motDePasse, compte.motDePasseHash))) {
    throw new AppError(400, "Mot de passe actuel incorrect");
  }
  return compte;
}

// Both updates are conditional, so the same code sent twice at once works only once.
export async function verifierCode(id: string, saisi: string): Promise<boolean> {
  const compte = await charger(id);
  const code = normaliser(saisi);
  const dernier = compte.deuxEtapesDernierPas ?? 0;
  const pas = compte.deuxEtapesSecret ? pasDuCode(compte.deuxEtapesSecret, code, dernier) : null;
  if (pas !== null) {
    const { modifiedCount } = await SuperAdmin.updateOne(trustedFilter({ _id: compte._id, deuxEtapesDernierPas: { $lt: pas } }), { $set: { deuxEtapesDernierPas: pas } });
    return modifiedCount === 1;
  }
  const secours = hashToken(code);
  const { modifiedCount } = await SuperAdmin.updateOne({ _id: compte._id, deuxEtapesSecours: secours }, { $pull: { deuxEtapesSecours: secours } });
  return modifiedCount === 1;
}

export async function preparer(id: string, motDePasse: string): Promise<{ secret: string; adresse: string }> {
  const compte = await charger(id, motDePasse);
  if (compte.deuxEtapesActif) throw new AppError(409, "La connexion en deux étapes est déjà activée.");
  const secret = nouveauSecret();
  await SuperAdmin.updateOne({ _id: compte._id }, { $set: { deuxEtapesSecret: secret, deuxEtapesDernierPas: 0 }, $unset: { deuxEtapesSecours: 1 } });
  return { secret, adresse: adresseTotp(secret, compte.email) };
}

// Switched on only once a code from the phone was accepted. The backup codes are shown this once.
export async function activer(id: string, code: string): Promise<string[]> {
  const compte = await charger(id);
  if (compte.deuxEtapesActif) throw new AppError(409, "La connexion en deux étapes est déjà activée.");
  if (!compte.deuxEtapesSecret || !(await verifierCode(id, code))) throw new AppError(400, CODE_INCORRECT);
  const codes = Array.from({ length: NB_CODES_SECOURS }, () => crypto.randomBytes(5).toString("hex"));
  await SuperAdmin.updateOne({ _id: compte._id }, { $set: { deuxEtapesActif: true, deuxEtapesSecours: codes.map(hashToken) } });
  return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
}

export async function desactiver(id: string, motDePasse: string, code: string): Promise<void> {
  const compte = await charger(id, motDePasse);
  if (!compte.deuxEtapesActif) return;
  if (!(await verifierCode(id, code))) throw new AppError(400, CODE_INCORRECT);
  await SuperAdmin.updateOne({ _id: compte._id }, { $set: { deuxEtapesActif: false }, $unset: { deuxEtapesSecret: 1, deuxEtapesSecours: 1 } });
}
