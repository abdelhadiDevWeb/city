import mongoose, { type Types } from "mongoose";
import { AbonnementUser } from "../models/AbonnementUser";
import { Admin, type AdminDocument } from "../models/Admin";
import { Annonce } from "../models/Annonce";
import { Appartement } from "../models/Appartement";
import { Batiment } from "../models/Batiment";
import { Charge } from "../models/Charge";
import { ConfigResidence } from "../models/ConfigResidence";
import { Depense } from "../models/Depense";
import { DocumentSyndic } from "../models/DocumentSyndic";
import { Incident } from "../models/Incident";
import { Message } from "../models/Message";
import { Personnel } from "../models/Personnel";
import { Post } from "../models/Post";
import { RefreshToken } from "../models/RefreshToken";
import { Residence } from "../models/Residence";
import { Tache } from "../models/Tache";
import { User, type UserDocument } from "../models/User";
import { revoquerAcces } from "./revocation.service";
import { AppError } from "../utils/AppError";
import { round2 } from "../utils/format";
import { isDuplicateKeyError, runAtomic, trustedFilter } from "../utils/mongo";
import { removeDocumentFiles } from "./documents.service";
import { deleteImagesOf } from "./postImages.service";
import { activeAccountIds, hasPaidSubscription } from "./accountStatus.service";

// `sanitizeFilter` rejects raw `$` operators in filters; these ids come from our own queries.
const trusted = trustedFilter;
const inIds = (ids: Types.ObjectId[]) => trusted({ $in: ids });

function responsable(admin: AdminDocument | undefined | null, activeIds: Set<string>) {
  if (!admin) return null;
  return {
    id: admin.id as string,
    prenom: admin.prenom,
    nom: admin.nom,
    email: admin.email,
    telephone: admin.telephone,
    role: admin.role,
    actif: activeIds.has(admin.id as string),
  };
}

function proprietaire(user: UserDocument | undefined) {
  if (!user) return null;
  return { id: user.id as string, prenom: user.prenom, nom: user.nom, email: user.email, telephone: user.telephone };
}

export async function listResidences() {
  const [residences, counts, admins] = await Promise.all([
    Residence.find().sort({ createdAt: -1 }),
    Batiment.aggregate<{ _id: Types.ObjectId; batiments: number }>([{ $group: { _id: "$idResidence", batiments: { $sum: 1 } } }]),
    Admin.find({ role: "admin", idResidence: trusted({ $ne: null }) }),
  ]);

  const countByResidence = new Map(counts.map((c) => [String(c._id), c.batiments]));
  const adminByResidence = new Map(admins.map((a) => [String(a.idResidence), a]));
  const activeIds = await activeAccountIds(admins);

  return residences.map((r) => ({
    ...r.toJSON(),
    maxBatiments: r.maxBatiments ?? 5,
    maxResidents: r.maxResidents ?? 100,
    batiments: countByResidence.get(r.id) ?? 0,
    admin: responsable(adminByResidence.get(r.id), activeIds),
  }));
}

export async function getResidenceDetails(id: string) {
  // Everything that belongs to the residence is read together, then what depends on it.
  const [residence, batiments, admin, sousAdmins, charges, owners] = await Promise.all([
    Residence.findById(id),
    Batiment.find({ idResidence: id }).sort({ nom: 1 }).collation({ locale: "fr", numericOrdering: true }),
    Admin.findOne({ role: "admin", idResidence: id }),
    Admin.find({ role: "sub_admin", idResidence: id }),
    Charge.find({ idResidence: id, statut: "impaye" }),
    User.find({ idResidence: id }),
  ]);
  if (!residence) throw new AppError(404, "Résidence introuvable");

  const [appartements, adminActif] = await Promise.all([
    Appartement.find({ idBatiment: inIds(batiments.map((b) => b._id)) }).sort({ etage: 1, nom: 1 }).collation({ locale: "fr", numericOrdering: true }),
    admin ? hasPaidSubscription(admin._id) : false,
  ]);
  const ownerById = new Map(owners.map((u) => [u.id as string, u]));
  const sousAdminByBatiment = new Map(sousAdmins.map((a) => [String(a.idBatiment), a]));
  // Sub-admins are active when their residence's admin is.
  const activeIds = new Set(admin && adminActif ? [admin, ...sousAdmins].map((a) => String(a._id)) : []);

  // Index charges by apartment ID
  const chargesByAppartement = new Map<string, typeof charges>();
  for (const c of charges) {
    if (c.idAppartement) {
      const aptKey = String(c.idAppartement);
      const list = chargesByAppartement.get(aptKey) ?? [];
      list.push(c);
      chargesByAppartement.set(aptKey, list);
    }
  }

  return {
    residence: {
      ...residence.toJSON(),
      maxBatiments: residence.maxBatiments ?? 5,
      maxResidents: residence.maxResidents ?? 100,
    },
    admin: responsable(admin, activeIds),
    batiments: batiments.map((b) => ({
      ...b.toJSON(),
      id: b.id as string,
      maxAppartements: b.maxAppartements ?? 50,
      sousAdmin: responsable(sousAdminByBatiment.get(b.id), activeIds),
      appartements: appartements
        .filter((a) => a.idBatiment.equals(b._id))
        .map((a) => {
          const aptCharges = chargesByAppartement.get(String(a._id)) ?? [];
          const unpaid = aptCharges.filter((c) => c.statut === "impaye");
          const totalDu = round2(unpaid.reduce((sum, c) => sum + (c.totalDu || 0), 0));
          const moisImpayes = unpaid.reduce((sum, c) => sum + (c.moisImpayes || 0), 0);
          const hasOwner = Boolean(a.idProprietaire);
          return {
            id: a.id as string,
            nom: a.nom,
            etage: a.etage,
            proprietaire: proprietaire(a.idProprietaire ? ownerById.get(String(a.idProprietaire)) : undefined),
            paiement: {
              statut: hasOwner ? (unpaid.length > 0 ? "impaye" : "paye") : "aucun",
              moisImpayes,
              totalDu,
            },
          };
        }),
    })),
  };
}

export async function createResidence(input: { nom: string; localisation: string; maxBatiments?: number; maxResidents?: number }) {
  const residence = await Residence.create({
    nom: input.nom,
    localisation: input.localisation,
    maxBatiments: input.maxBatiments ?? 5,
    maxResidents: input.maxResidents ?? 100,
  });
  return { ...residence.toJSON(), batiments: 0, admin: null };
}

export async function createBatiment(
  residenceId: string,
  input: { nom: string; etages: number; maxAppartements?: number },
  isSuperAdmin = false,
) {
  const residence = await Residence.findById(residenceId);
  if (!residence) throw new AppError(404, "Résidence introuvable");

  const currentCount = await Batiment.countDocuments({ idResidence: residence._id });
  const maxAllowed = residence.maxBatiments ?? 5;
  if (!isSuperAdmin && currentCount >= maxAllowed) {
    throw new AppError(403, `Quota atteint : cette résidence est limitée à ${maxAllowed} bâtiment(s). Seul le Super Admin peut modifier cette limite.`);
  }

  try {
    const batiment = await Batiment.create({
      nom: input.nom,
      etages: input.etages,
      idResidence: residenceId,
      maxAppartements: input.maxAppartements ?? 50,
    });
    return batiment.toJSON();
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new AppError(409, "Un bâtiment porte déjà ce nom dans cette résidence");
    throw err;
  }
}

export async function updateResidence(
  id: string,
  input: { nom?: string; localisation?: string; maxBatiments?: number; maxResidents?: number },
  isSuperAdmin = false,
) {
  const residence = await Residence.findById(id);
  if (!residence) throw new AppError(404, "Résidence introuvable");
  if (input.nom !== undefined) residence.nom = input.nom;
  if (input.localisation !== undefined) residence.localisation = input.localisation;
  if (input.maxBatiments !== undefined && isSuperAdmin) {
    residence.maxBatiments = input.maxBatiments;
  }
  if (input.maxResidents !== undefined && isSuperAdmin) {
    residence.maxResidents = input.maxResidents;
  }
  await residence.save();
  return residence.toJSON();
}

export async function deleteResidence(id: string) {
  const residence = await Residence.findById(id);
  if (!residence) throw new AppError(404, "Résidence introuvable");

  const batiments = await Batiment.find({ idResidence: residence._id });
  const batimentIds = batiments.map((b) => b._id);

  const users = await User.find({ idResidence: residence._id });
  const userIds = users.map((u) => u._id);

  const filesToRemove = (await DocumentSyndic.find(trusted({ idResidence: residence._id, fichierId: { $type: "objectId" as const } }), { fichierId: 1 })).flatMap((d) => (d.fichierId ? [d.fichierId] : []));
  const byResidence = { idResidence: residence._id };

  // All or nothing (when the database supports transactions), so a failure can't leave orphans.
  // Subscriptions and the audit log are kept: they are the platform's own billing history.
  await runAtomic(async (session) => {
    const opts = { session };
    await Residence.deleteOne({ _id: residence._id }, opts);
    await Batiment.deleteMany(byResidence, opts);
    if (batimentIds.length > 0) await Appartement.deleteMany({ idBatiment: inIds(batimentIds) }, opts);
    await User.deleteMany(byResidence, opts);
    if (userIds.length > 0) await RefreshToken.deleteMany({ accountType: "User", accountId: inIds(userIds) }, opts);
    for (const model of [Charge, Depense, Incident, Personnel, Tache, Annonce, DocumentSyndic, ConfigResidence, Message, Post] as const) {
      await (model as unknown as { deleteMany: (f: object, o: object) => Promise<unknown> }).deleteMany(byResidence, opts);
    }
    await Admin.updateMany(byResidence, { $set: { idResidence: null, idBatiment: null } }, opts);
  });

  await revoquerAcces(userIds.map(String));
  // Attached files live outside the transaction (GridFS); removed once the records are gone.
  await removeDocumentFiles(filesToRemove);
  await deleteImagesOf({ idResidence: String(residence._id) });
  return { ok: true };
}

export async function updateBatiment(
  residenceId: string,
  batimentId: string,
  input: { nom?: string; etages?: number; maxAppartements?: number },
) {
  // Scoped to the residence in the URL, so a caller can never reach another residence's building.
  const batiment = await Batiment.findOne({ _id: batimentId, idResidence: residenceId });
  if (!batiment) throw new AppError(404, "Bâtiment introuvable");
  if (input.nom !== undefined) batiment.nom = input.nom;
  if (input.etages !== undefined) batiment.etages = input.etages;
  if (input.maxAppartements !== undefined) batiment.maxAppartements = input.maxAppartements;
  try {
    await batiment.save();
    return batiment.toJSON();
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new AppError(409, "Un bâtiment porte déjà ce nom dans cette résidence");
    throw err;
  }
}

export async function deleteBatiment(residenceId: string, batimentId: string) {
  // Scoped to the residence in the URL, so a caller can never reach another residence's building.
  const batiment = await Batiment.findOne({ _id: batimentId, idResidence: residenceId });
  if (!batiment) throw new AppError(404, "Bâtiment introuvable");

  const appartements = await Appartement.find({ idBatiment: batiment._id });
  const appartementIds = appartements.map((a) => a._id);

  const userQuery = appartementIds.length > 0
    ? trusted({ $or: [{ idBatiment: batiment._id }, { idAppartement: inIds(appartementIds) }] })
    : { idBatiment: batiment._id };

  const users = await User.find(userQuery);
  const userIds = users.map((u) => u._id);

  // Charges of this building only, matched by id (never by name or phone, which other
  // residents can share).
  const chargeOr: Record<string, unknown>[] = [{ idBatiment: batiment._id }];
  if (appartementIds.length > 0) {
    chargeOr.push({ idAppartement: inIds(appartementIds) });
  }

  const chargeFilter = chargeOr.length > 1 ? trusted({ $or: chargeOr }) : chargeOr[0]!;
  const byBatiment = { idBatiment: batiment._id };

  await runAtomic(async (session) => {
    const opts = { session };
    await Batiment.deleteOne({ _id: batiment._id }, opts);
    await Appartement.deleteMany(byBatiment, opts);
    await Charge.deleteMany(chargeFilter, opts);
    // Records that only concerned this building go with it.
    await Incident.deleteMany(byBatiment, opts);
    await Annonce.deleteMany(byBatiment, opts);
    await Message.deleteMany(byBatiment, opts);
    if (userIds.length > 0) {
      await User.deleteMany({ _id: inIds(userIds) }, opts);
      await RefreshToken.deleteMany({ accountType: "User", accountId: inIds(userIds) }, opts);
      await Message.deleteMany({ idAuthor: inIds(userIds) }, opts);
      await Message.deleteMany({ idRecipient: inIds(userIds) }, opts);
      await Post.deleteMany({ idAuthor: inIds(userIds) }, opts);
    }
    await Admin.updateMany(byBatiment, { $set: { idBatiment: null } }, opts);
  });
  await revoquerAcces(userIds.map(String));
  await deleteImagesOf({ userIds: userIds.map(String) });
  return { ok: true };
}
