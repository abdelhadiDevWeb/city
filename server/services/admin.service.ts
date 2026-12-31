import type { Types } from "mongoose";
import { AbonnementUser } from "../models/AbonnementUser";
import { Admin, type AdminRole } from "../models/Admin";
import { Batiment } from "../models/Batiment";
import { Residence } from "../models/Residence";
import { AppError } from "../utils/AppError";
import { isDuplicateKeyError } from "../utils/mongo";
import { isLoginEmailTaken } from "./account.service";
import { hashPassword, loadActiveAdmin, revokeAllSessions } from "./auth.service";
import { generateTemporaryPassword } from "./token.service";

export type CreateAdminInput = {
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  wilaya: string;
  daira: string;
  baladia: string;
  // Optional: a random one-time password is generated when left empty.
  password?: string;
} & ({ role: Extract<AdminRole, "admin">; idResidence: string } | { role: Extract<AdminRole, "sub_admin">; idBatiment: string });

// Resolves where the new account is responsible, rejecting posts that are already taken.
async function resolveAssignment(input: CreateAdminInput): Promise<{ idResidence: Types.ObjectId; idBatiment: Types.ObjectId | null }> {
  if (input.role === "admin") {
    const residence = await Residence.findById(input.idResidence);
    if (!residence) throw new AppError(404, "Résidence introuvable");
    if (await Admin.exists({ role: "admin", idResidence: residence._id })) {
      throw new AppError(409, "Cette résidence a déjà un admin responsable");
    }
    return { idResidence: residence._id, idBatiment: null };
  }

  const batiment = await Batiment.findById(input.idBatiment);
  if (!batiment) throw new AppError(404, "Bâtiment introuvable");
  if (await Admin.exists({ role: "sub_admin", idBatiment: batiment._id })) {
    throw new AppError(409, "Ce bâtiment a déjà un sub admin responsable");
  }
  return { idResidence: batiment.idResidence, idBatiment: batiment._id };
}

export async function createAdminAccount(input: CreateAdminInput, actor?: { sub: string; roles: string[] }) {
  if (actor && !actor.roles.includes("super_admin")) {
    if (input.role !== "sub_admin") {
      throw new AppError(403, "Un admin ne peut créer que des sous-admins.");
    }
    const creator = await loadActiveAdmin(actor.sub);
    if (!creator || !creator.idResidence) {
      throw new AppError(403, "Votre compte n'est associé à aucune résidence.");
    }
    const batiment = await Batiment.findById(input.idBatiment);
    if (!batiment || !batiment.idResidence.equals(creator.idResidence)) {
      throw new AppError(403, "Vous ne pouvez assigner un sous-admin qu'à un bâtiment de votre résidence.");
    }
  }

  const assignment = await resolveAssignment(input);
  if (await isLoginEmailTaken(input.email)) throw new AppError(409, "Cet email est déjà utilisé");

  // The account owner must replace this password at first login: whoever created it knows it.
  const temporaryPassword = input.password?.trim() || generateTemporaryPassword();
  try {
    const admin = await Admin.create({
      prenom: input.prenom,
      nom: input.nom,
      email: input.email,
      telephone: input.telephone,
      wilaya: input.wilaya,
      daira: input.daira,
      baladia: input.baladia,
      role: input.role,
      ...assignment,
      motDePasseHash: await hashPassword(temporaryPassword),
      mustChangePassword: true,
    });
    return { ...admin.toJSON(), temporaryPassword };
  } catch (err) {
    // Lost a race with a concurrent request: same email, or the post was just filled.
    if (isDuplicateKeyError(err)) throw new AppError(409, "Cet email est déjà utilisé ou ce poste vient d'être attribué");
    throw err;
  }
}

export async function updateAdminAccount(
  id: string,
  input: Partial<{
    prenom: string;
    nom: string;
    email: string;
    telephone: string;
    wilaya: string;
    daira: string;
    baladia: string;
    password?: string;
  }>,
  actor?: { sub: string; roles: string[] },
) {
  const admin = await Admin.findById(id);
  if (!admin) throw new AppError(404, "Compte admin introuvable");

  if (actor && !actor.roles.includes("super_admin")) {
    const creator = await loadActiveAdmin(actor.sub);
    if (!creator || !creator.idResidence || !admin.idResidence || !admin.idResidence.equals(creator.idResidence)) {
      throw new AppError(403, "Vous ne pouvez modifier que les sous-admins de votre résidence.");
    }
    if (admin.role !== "sub_admin") {
      throw new AppError(403, "Vous ne pouvez modifier que des sous-admins.");
    }
  }

  if (input.email && input.email !== admin.email) {
    if (await isLoginEmailTaken(input.email)) throw new AppError(409, "Cet email est déjà utilisé");
    admin.email = input.email;
  }
  if (input.prenom !== undefined) admin.prenom = input.prenom;
  if (input.nom !== undefined) admin.nom = input.nom;
  if (input.telephone !== undefined) admin.telephone = input.telephone;
  if (input.wilaya !== undefined) admin.wilaya = input.wilaya;
  if (input.daira !== undefined) admin.daira = input.daira;
  if (input.baladia !== undefined) admin.baladia = input.baladia;
  // A password set by someone else is temporary: the owner replaces it at next login.
  if (input.password) {
    admin.motDePasseHash = await hashPassword(input.password);
    admin.mustChangePassword = true;
  }

  await admin.save();
  if (input.password) await revokeAllSessions(id);
  return admin.toJSON();
}

export async function deleteAdminAccount(id: string, actor?: { sub: string; roles: string[] }) {
  const admin = await Admin.findById(id);
  if (!admin) throw new AppError(404, "Compte admin introuvable");

  if (actor && !actor.roles.includes("super_admin")) {
    const creator = await loadActiveAdmin(actor.sub);
    if (!creator || !creator.idResidence || !admin.idResidence || !admin.idResidence.equals(creator.idResidence)) {
      throw new AppError(403, "Vous ne pouvez supprimer que les sous-admins de votre résidence.");
    }
    if (admin.role !== "sub_admin") {
      throw new AppError(403, "Vous ne pouvez supprimer que des sous-admins.");
    }
  }

  await Promise.all([
    Admin.findByIdAndDelete(id),
    AbonnementUser.deleteMany({ idAdmin: admin._id }),
  ]);
  await revokeAllSessions(id);
  return { ok: true };
}

// An admin whose residence was deleted keeps the account (and its subscriptions) without a
// post: the Super Admin puts them in charge of another residence that has no admin.
export async function reassignAdmin(id: string, idResidence: string) {
  const admin = await Admin.findById(id);
  if (!admin) throw new AppError(404, "Compte admin introuvable");
  if (admin.role !== "admin") throw new AppError(400, "Seul un admin peut être attribué à une résidence.");
  if (admin.idResidence) throw new AppError(409, "Cet admin est déjà responsable d'une résidence");
  const residence = await Residence.findById(idResidence);
  if (!residence) throw new AppError(404, "Résidence introuvable");
  try {
    // Claimed only while still unassigned; the unique index refuses a second admin on the residence.
    const updated = await Admin.findOneAndUpdate({ _id: admin._id, idResidence: null }, { $set: { idResidence: residence._id } }, { new: true });
    if (!updated) throw new AppError(409, "Cet admin est déjà responsable d'une résidence");
    return { admin: updated.toJSON(), residence: { id: residence.id as string, nom: residence.nom } };
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new AppError(409, "Cette résidence a déjà un admin responsable");
    throw err;
  }
}

// Staff-side "forgot password": a new one-time password, all sessions signed out.
// Super Admins reset anyone; an admin only the sub-admins of their residence.
export async function resetAdminPassword(id: string, actor: { sub: string; roles: string[] }) {
  const admin = await Admin.findById(id);
  if (!admin) throw new AppError(404, "Compte admin introuvable");

  if (!actor.roles.includes("super_admin")) {
    const creator = await loadActiveAdmin(actor.sub);
    const sameResidence = !!creator?.idResidence && !!admin.idResidence && admin.idResidence.equals(creator.idResidence);
    if (!sameResidence || admin.role !== "sub_admin") {
      throw new AppError(403, "Vous ne pouvez réinitialiser que les sous-admins de votre résidence.");
    }
  }

  const temporaryPassword = generateTemporaryPassword();
  admin.motDePasseHash = await hashPassword(temporaryPassword);
  admin.mustChangePassword = true;
  await admin.save();
  await Admin.updateOne({ _id: admin._id }, { $set: { tentativesEchouees: 0, verrouilleJusqua: null } });
  await revokeAllSessions(id);
  return { temporaryPassword };
}
