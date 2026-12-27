import mongoose, { type Types } from "mongoose";
import type { AdminDocument } from "../models/Admin";
import { Appartement, type AppartementDocument } from "../models/Appartement";
import { Batiment, type BatimentDocument } from "../models/Batiment";
import { RefreshToken } from "../models/RefreshToken";
import { Residence } from "../models/Residence";
import { User, type UserDocument } from "../models/User";
import { AppError } from "../utils/AppError";
import { isDuplicateKeyError, trustedFilter } from "../utils/mongo";
import { isLoginEmailTaken } from "./account.service";
import { hashPassword, revokeAllSessions } from "./auth.service";
import { generateTemporaryPassword } from "./token.service";

// `sanitizeFilter` rejects raw `$` operators in filters; these ids come from our own queries.
const trusted = trustedFilter;
const inIds = (ids: Types.ObjectId[]) => trusted({ $in: ids });
const FLAT_COLLATION = { locale: "fr", strength: 1 };

export type NewResident = {
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  nin?: string | null;
  idBatiment: string;
  etage: number;
  appartement: string;
  password?: string;
};

export type ActorInfo = { sub: string; roles: string[] } | AdminDocument;

const etageLabel = (etage: number) => (etage === 0 ? "rez-de-chaussée" : etage === 1 ? "1er étage" : `${etage}e étage`);

function isSuperAdminActor(actor: ActorInfo): boolean {
  if ("roles" in actor && Array.isArray(actor.roles)) {
    return actor.roles.includes("super_admin");
  }
  return false;
}

// An admin manages the users of his residence; a sub_admin only those of his building; super_admin can see all.
function scopeOf(actor: ActorInfo, residenceIdFilter?: string) {
  if (isSuperAdminActor(actor)) {
    return residenceIdFilter ? { idResidence: new mongoose.Types.ObjectId(residenceIdFilter) } : {};
  }
  const admin = actor as AdminDocument;
  if (admin.role === "admin") {
    if (!admin.idResidence) throw new AppError(403, "Aucune résidence ne vous est attribuée");
    return { idResidence: admin.idResidence };
  }
  if (!admin.idBatiment) throw new AppError(403, "Aucun bâtiment ne vous est attribué");
  return { idBatiment: admin.idBatiment };
}

function residentJson(user: UserDocument, batiment: BatimentDocument | undefined, appartement: AppartementDocument | undefined) {
  return {
    ...user.toJSON(),
    id: user.id as string,
    batiment: batiment ? { id: batiment.id as string, nom: batiment.nom } : null,
    appartement: appartement ? { id: appartement.id as string, nom: appartement.nom, etage: appartement.etage } : null,
  };
}

export async function listResidents(actor: ActorInfo, residenceIdFilter?: string) {
  const users = await User.find(scopeOf(actor, residenceIdFilter)).sort({ createdAt: -1 });
  const batimentIds = users.flatMap((u) => (u.idBatiment ? [u.idBatiment] : []));
  const appartementIds = users.flatMap((u) => (u.idAppartement ? [u.idAppartement] : []));

  const [batiments, appartements] = await Promise.all([
    batimentIds.length ? Batiment.find({ _id: inIds(batimentIds) }) : [],
    appartementIds.length ? Appartement.find({ _id: inIds(appartementIds) }) : [],
  ]);
  const batimentById = new Map(batiments.map((b) => [b.id as string, b]));
  const appartementById = new Map(appartements.map((a) => [a.id as string, a]));

  const activeResidents = users.filter((u) => u.idBatiment && batimentById.has(String(u.idBatiment)));

  return activeResidents.map((u) =>
    residentJson(u, batimentById.get(String(u.idBatiment)), appartementById.get(String(u.idAppartement))),
  );
}

// Reuses the flat if it already exists in the building and is free; creates it otherwise (enforcing maxAppartements).
async function findOrCreateFlat(batiment: BatimentDocument, nom: string, etage: number): Promise<AppartementDocument> {
  const existing = await Appartement.findOne({ idBatiment: batiment._id, nom }).collation(FLAT_COLLATION);
  if (existing) {
    if (existing.idProprietaire) throw new AppError(409, `L'appartement ${existing.nom} a déjà un propriétaire`);
    if (existing.etage !== etage) {
      throw new AppError(409, `L'appartement ${existing.nom} existe déjà au ${etageLabel(existing.etage)} de ce bâtiment`);
    }
    return existing;
  }

  const maxAllowed = batiment.maxAppartements ?? 50;
  const currentCount = await Appartement.countDocuments({ idBatiment: batiment._id });
  if (currentCount >= maxAllowed) {
    throw new AppError(403, `Quota d'appartements atteint (${maxAllowed} max) pour le bâtiment ${batiment.nom}`);
  }

  try {
    return await Appartement.create({ idBatiment: batiment._id, nom, etage });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new AppError(409, "Cet appartement vient d'être créé par quelqu'un d'autre, réessayez");
    throw err;
  }
}

function assertFloor(batiment: BatimentDocument, etage: number) {
  if (etage > batiment.etages) {
    throw new AppError(400, `Le bâtiment ${batiment.nom} a ${batiment.etages} étage(s) : choisissez un étage entre 0 (rez-de-chaussée) et ${batiment.etages}`);
  }
}

// Moves a resident to another flat of the same residence, or corrects the floor of the current one.
// The old flat becomes vacant; charges already issued stay with the resident.
async function moveResident(user: UserDocument, actor: ActorInfo, input: { idBatiment?: string; etage?: number; appartement?: string }) {
  const batiment = await Batiment.findById(input.idBatiment ?? user.idBatiment);
  if (!batiment || !user.idResidence || !batiment.idResidence.equals(user.idResidence)) {
    throw new AppError(404, "Bâtiment introuvable dans cette résidence");
  }
  if (!isSuperAdminActor(actor)) {
    const scope = scopeOf(actor);
    if ("idBatiment" in scope && !batiment._id.equals(scope.idBatiment)) {
      throw new AppError(403, "Vous ne pouvez ajouter des résidents que dans votre bâtiment");
    }
  }

  const current = user.idAppartement ? await Appartement.findById(user.idAppartement) : null;
  const nom = input.appartement ?? current?.nom;
  const etage = input.etage ?? current?.etage ?? 0;
  if (!nom) return;

  const sameFlat = !!current && current.idBatiment.equals(batiment._id) && current.nom.toLowerCase() === nom.toLowerCase();
  if (sameFlat && current.etage === etage) return;
  assertFloor(batiment, etage);
  if (sameFlat) {
    current.etage = etage;
    await current.save();
    return;
  }

  const flat = await findOrCreateFlat(batiment, nom, etage);
  const claimed = await Appartement.updateOne({ _id: flat._id, idProprietaire: null }, { $set: { idProprietaire: user._id } });
  if (claimed.modifiedCount === 0) throw new AppError(409, `L'appartement ${flat.nom} vient d'être attribué à un autre propriétaire`);
  user.idBatiment = batiment._id;
  user.idAppartement = flat._id;
  await user.save();
  if (current) await Appartement.updateOne({ _id: current._id, idProprietaire: user._id }, { $set: { idProprietaire: null } });
}

export async function createResident(actor: ActorInfo, input: NewResident) {
  const batiment = await Batiment.findById(input.idBatiment);
  if (!batiment) throw new AppError(404, "Bâtiment introuvable");

  if (!isSuperAdminActor(actor)) {
    const scope = scopeOf(actor);
    const allowed = "idResidence" in scope ? batiment.idResidence.equals(scope.idResidence) : batiment._id.equals(scope.idBatiment);
    if (!allowed) {
      const admin = actor as AdminDocument;
      throw new AppError(
        403,
        admin.role === "admin" ? "Ce bâtiment n'appartient pas à votre résidence" : "Vous ne pouvez ajouter des résidents que dans votre bâtiment",
      );
    }
  }

  assertFloor(batiment, input.etage);

  if (batiment.idResidence) {
    const residence = await Residence.findById(batiment.idResidence);
    if (residence && residence.maxResidents) {
      const currentCount = await User.countDocuments({ idResidence: residence._id });
      if (currentCount >= residence.maxResidents) {
        throw new AppError(403, `Quota atteint : cette résidence est limitée à ${residence.maxResidents} résidents. Contactez le Super Admin pour une extension.`);
      }
    }
  }

  const cleanedNin = input.nin?.trim() ? input.nin.trim() : null;
  const [emailTaken, ninTaken] = await Promise.all([
    isLoginEmailTaken(input.email),
    cleanedNin ? User.exists({ nin: cleanedNin }) : Promise.resolve(null),
  ]);
  if (emailTaken) throw new AppError(409, "Cet email est déjà utilisé par un compte (résident ou administrateur)");
  if (ninTaken) throw new AppError(409, "Ce NIN est déjà enregistré pour un autre résident");

  const appartement = await findOrCreateFlat(batiment, input.appartement, input.etage);

  // A unique random password unless staff typed one. Either way the resident must replace it
  // at first login, since someone else knows it.
  const initialPassword = input.password?.trim() || generateTemporaryPassword();
  const motDePasseHash = await hashPassword(initialPassword);

  let user: UserDocument;
  try {
    user = await User.create({
      prenom: input.prenom,
      nom: input.nom,
      email: input.email,
      telephone: input.telephone,
      ...(cleanedNin ? { nin: cleanedNin } : {}),
      motDePasseHash,
      mustChangePassword: true,
      idResidence: batiment.idResidence,
      idBatiment: batiment._id,
      idAppartement: appartement._id,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new AppError(409, "Cet email ou ce NIN vient d'être enregistré pour un autre résident");
    throw err;
  }

  // Claim the flat atomically so two concurrent requests can't both become its owner.
  const claimed = await Appartement.findOneAndUpdate(
    { _id: appartement._id, idProprietaire: null },
    { $set: { idProprietaire: user._id } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    await User.deleteOne({ _id: user._id });
    throw new AppError(409, `L'appartement ${appartement.nom} vient d'être attribué à un autre propriétaire`);
  }

  return {
    ...residentJson(user, batiment, claimed),
    temporaryPassword: initialPassword,
  };
}

// Staff-side "forgot password": issues a new one-time password and signs the resident out everywhere.
export async function resetResidentPassword(id: string, actor: ActorInfo) {
  const user = await User.findById(id);
  if (!user) throw new AppError(404, "Résident introuvable");

  if (!isSuperAdminActor(actor)) {
    const scope = scopeOf(actor);
    const allowed = "idResidence" in scope ? user.idResidence?.equals(scope.idResidence) : user.idBatiment?.equals(scope.idBatiment);
    if (!allowed) throw new AppError(403, "Action interdite sur ce résident");
  }

  const temporaryPassword = generateTemporaryPassword();
  await User.updateOne(
    { _id: user._id },
    { $set: { motDePasseHash: await hashPassword(temporaryPassword), mustChangePassword: true, tentativesEchouees: 0, verrouilleJusqua: null } },
  );
  await revokeAllSessions(String(user._id));
  return { temporaryPassword };
}

export async function updateResident(
  id: string,
  actor: ActorInfo,
  input: Partial<{
    prenom: string;
    nom: string;
    telephone: string;
    email: string;
    nin: string | null;
    idBatiment: string;
    etage: number;
    appartement: string;
  }>,
) {
  const user = await User.findById(id);
  if (!user) throw new AppError(404, "Résident introuvable");

  if (!isSuperAdminActor(actor)) {
    const scope = scopeOf(actor);
    const allowed = "idResidence" in scope ? user.idResidence?.equals(scope.idResidence) : user.idBatiment?.equals(scope.idBatiment);
    if (!allowed) throw new AppError(403, "Action interdite sur ce résident");
  }

  if (input.email && input.email !== user.email) {
    if (await isLoginEmailTaken(input.email)) throw new AppError(409, "Cet email est déjà utilisé");
    user.email = input.email;
  }
  if (input.nin !== undefined) {
    const nin = input.nin?.trim() || null;
    if (nin && nin !== user.nin && (await User.exists({ nin }))) throw new AppError(409, "Ce NIN est déjà enregistré pour un autre résident");
    user.nin = nin;
  }
  if (input.prenom !== undefined) user.prenom = input.prenom;
  if (input.nom !== undefined) user.nom = input.nom;
  if (input.telephone !== undefined) user.telephone = input.telephone;

  // First, so that a refused move changes nothing at all.
  if (input.idBatiment !== undefined || input.etage !== undefined || input.appartement !== undefined) {
    await moveResident(user, actor, input);
  }
  await user.save();
  return user.toJSON();
}

export async function deleteResident(id: string, actor: ActorInfo) {
  const user = await User.findById(id);
  if (!user) throw new AppError(404, "Résident introuvable");

  if (!isSuperAdminActor(actor)) {
    const scope = scopeOf(actor);
    const allowed = "idResidence" in scope ? user.idResidence?.equals(scope.idResidence) : user.idBatiment?.equals(scope.idBatiment);
    if (!allowed) throw new AppError(403, "Action interdite sur ce résident");
  }

  // Financial history is kept: the charges stay, linked by idUser and idAppartement and still
  // showing the name and flat at the time. Only the account and its flat ownership go.
  await Promise.all([
    User.findByIdAndDelete(id),
    RefreshToken.deleteMany({ accountType: "User", accountId: user._id }),
    Appartement.updateMany({ idProprietaire: user._id }, { $set: { idProprietaire: null } }),
  ]);

  return { ok: true };
}
