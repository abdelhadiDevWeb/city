import mongoose from "mongoose";
import { Appartement } from "../models/Appartement";
import { Batiment } from "../models/Batiment";
import { Charge, type ChargeDocument } from "../models/Charge";
import { ConfigResidence } from "../models/ConfigResidence";
import { Depense } from "../models/Depense";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { isDuplicateKeyError, trustedFilter } from "../utils/mongo";

const trusted = trustedFilter;
const oid = (id: string) => new mongoose.Types.ObjectId(id);

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// "2026-11" → "novembre 2026"
export function periodeLabel(periode: string): string {
  const [y, m] = periode.split("-").map(Number);
  return `${MOIS[(m ?? 1) - 1]} ${y}`;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Charges of a sub-admin are limited to their building.
function chargeScope(idResidence: string, idBatiment?: string): Record<string, unknown> {
  const filter: Record<string, unknown> = { idResidence: oid(idResidence) };
  if (idBatiment) filter.idBatiment = oid(idBatiment);
  return filter;
}

export async function getFinances(idResidence: string, idBatiment?: string) {
  const [charges, allDepenses] = await Promise.all([
    Charge.find(chargeScope(idResidence, idBatiment)).sort({ createdAt: -1 }),
    Depense.find({ idResidence: oid(idResidence) }).sort({ createdAt: -1 }),
  ]);

  // Arrears per flat = number of its unpaid months (computed, not stored on one row).
  const unpaidMonthsByFlat = new Map<string, number>();
  for (const c of charges) {
    if (c.statut === "impaye" && c.idAppartement) {
      const key = String(c.idAppartement);
      unpaidMonthsByFlat.set(key, (unpaidMonthsByFlat.get(key) ?? 0) + 1);
    }
  }

  const impayes = charges
    .filter((c) => c.statut === "impaye")
    .map((c) => ({
      id: String(c._id),
      logement: c.logement,
      resident: c.resident,
      telephone: c.telephone,
      periode: c.periode ?? null,
      lignes: c.lignes ?? [],
      moisImpayes: c.idAppartement ? unpaidMonthsByFlat.get(String(c.idAppartement)) ?? 1 : c.moisImpayes,
      dernierReglement: c.dernierReglement,
      totalDu: c.totalDu,
      idUser: c.idUser ? String(c.idUser) : null,
      createdAt: c.createdAt?.toISOString(),
    }));

  const paiements = charges
    .filter((c) => c.statut === "paye")
    .map((c) => ({
      id: String(c._id),
      date: c.datePaiement ? new Date(c.datePaiement).toLocaleDateString("fr-FR") : "Récemment",
      dateIso: c.datePaiement ? c.datePaiement.toISOString() : c.createdAt?.toISOString(),
      logement: c.logement,
      resident: c.resident,
      telephone: c.telephone,
      periode: c.periode ?? null,
      mode: c.modePaiement ?? "Espèces",
      reference: c.reference ?? `REF-${String(c._id).slice(-6)}`,
      montant: c.totalDu,
      encaissePar: c.encaissePar ?? "Syndic",
    }));

  const depensesList = allDepenses
    .filter((d) => d.typeDepense === "depense")
    .map((d) => ({
      id: String(d._id),
      date: d.date,
      categorie: d.categorie,
      fournisseur: d.fournisseur,
      description: d.description,
      statut: d.statut,
      montant: d.montant,
    }));

  const facturesList = allDepenses
    .filter((d) => d.typeDepense === "facture")
    .map((d) => ({
      id: String(d._id),
      fournisseur: d.fournisseur,
      service: d.service,
      periode: d.periode,
      echeance: d.echeance,
      statut: d.statut as "Payée" | "À payer" | "En retard",
      montant: d.montant,
    }));

  return { impayes, paiements, depenses: depensesList, factures: facturesList };
}

export async function encaisser(
  idResidence: string,
  chargeId: string,
  input: { modePaiement?: string; reference?: string; encaissePar?: string },
  idBatiment?: string,
) {
  const charge = await Charge.findOne(trusted({ _id: oid(chargeId), ...chargeScope(idResidence, idBatiment) }));
  if (!charge) throw new AppError(404, "Charge introuvable ou en dehors de votre périmètre");
  if (charge.statut === "paye") throw new AppError(409, "Cette charge est déjà réglée");

  charge.statut = "paye";
  charge.moisImpayes = 0;
  charge.datePaiement = new Date();
  charge.modePaiement = input.modePaiement || "Espèces";
  charge.reference = input.reference || `ENC-${Date.now().toString().slice(-6)}`;
  charge.dernierReglement = new Date().toLocaleDateString("fr-FR");
  if (input.encaissePar) charge.encaissePar = input.encaissePar;
  await charge.save();

  return charge.toJSON();
}

// Manual payment entry. When a flat is given, the payment is linked to it and its owner.
export async function createPaiement(
  idResidence: string,
  input: {
    logement: string;
    resident: string;
    telephone?: string;
    montant: number;
    modePaiement: string;
    reference?: string;
    idAppartement?: string;
    encaissePar?: string;
  },
  idBatiment?: string,
) {
  let link: { idBatiment?: mongoose.Types.ObjectId; idAppartement?: mongoose.Types.ObjectId; idUser?: mongoose.Types.ObjectId | null } = {};
  if (input.idAppartement) {
    const flat = await Appartement.findById(input.idAppartement);
    const batiment = flat ? await Batiment.findOne({ _id: flat.idBatiment, idResidence: oid(idResidence) }) : null;
    if (!flat || !batiment) throw new AppError(404, "Appartement introuvable dans cette résidence");
    if (idBatiment && String(batiment._id) !== idBatiment) throw new AppError(403, "Cet appartement n'est pas dans votre bâtiment");
    link = { idBatiment: batiment._id, idAppartement: flat._id, idUser: flat.idProprietaire ?? null };
  } else if (idBatiment) {
    link = { idBatiment: oid(idBatiment) };
  }

  const charge = await Charge.create({
    idResidence,
    ...link,
    logement: input.logement,
    resident: input.resident,
    telephone: input.telephone ?? "",
    moisImpayes: 0,
    totalDu: input.montant,
    statut: "paye",
    modePaiement: input.modePaiement,
    reference: input.reference || `PAY-${Date.now().toString().slice(-6)}`,
    datePaiement: new Date(),
    dernierReglement: new Date().toLocaleDateString("fr-FR"),
    encaissePar: input.encaissePar || "Syndic",
  });
  return charge.toJSON();
}

export async function createDepense(
  idResidence: string,
  input: {
    categorie: string;
    fournisseur: string;
    service?: string;
    description?: string;
    montant: number;
    statut: "Payée" | "À payer" | "En retard" | "En attente";
    echeance?: string;
    periode?: string;
    typeDepense?: "depense" | "facture";
  },
) {
  const now = new Date().toLocaleDateString("fr-FR");
  const depense = await Depense.create({
    idResidence,
    date: now,
    categorie: input.categorie,
    fournisseur: input.fournisseur,
    service: input.service || "",
    description: input.description || "",
    montant: input.montant,
    statut: input.statut,
    echeance: input.echeance || now,
    periode: input.periode || "Courante",
    typeDepense: input.typeDepense || "depense",
  });
  return depense.toJSON();
}

export async function payerFacture(idResidence: string, factureId: string) {
  const facture = await Depense.findOne({ _id: factureId, idResidence });
  if (!facture) throw new AppError(404, "Facture introuvable");
  facture.statut = "Payée";
  await facture.save();
  return facture.toJSON();
}

// Monthly call for funds. The amount comes from the residence's active charge types:
// a type whose "Appliqué à" names a building applies to that building only, any other
// value ("Tous les logements") applies to every flat. Idempotent per flat and month.
export async function genererCharges(idResidence: string, periode: string, idBatiment?: string) {
  const resId = oid(idResidence);
  const config = await ConfigResidence.findOne({ idResidence: resId });
  const types = (config?.typesCharges ?? []).filter((t) => t.actif && t.montantMensuel > 0);
  if (types.length === 0) {
    throw new AppError(400, "Aucun type de charge actif : configurez d'abord les charges mensuelles (Configuration & Types).");
  }

  const batQuery: Record<string, unknown> = { idResidence: resId };
  if (idBatiment) batQuery._id = oid(idBatiment);
  const batiments = await Batiment.find(batQuery);
  const allBatiments = idBatiment ? await Batiment.find({ idResidence: resId }) : batiments;
  const batimentNames = new Set(allBatiments.map((b) => normalize(b.nom)));

  const appartements = await Appartement.find({ idBatiment: trusted({ $in: batiments.map((b) => b._id) }) });
  const ownerIds = appartements.flatMap((a) => (a.idProprietaire ? [a.idProprietaire] : []));
  const owners = ownerIds.length ? await User.find({ _id: trusted({ $in: ownerIds }) }) : [];
  const ownerById = new Map(owners.map((u) => [String(u._id), u]));
  const batimentById = new Map(batiments.map((b) => [String(b._id), b]));

  let created = 0;
  let skipped = 0;
  let sansProprietaire = 0;

  for (const apt of appartements) {
    const owner = apt.idProprietaire ? ownerById.get(String(apt.idProprietaire)) : undefined;
    // Nobody to bill: no invented names or phone numbers.
    if (!owner) {
      sansProprietaire++;
      continue;
    }
    const batiment = batimentById.get(String(apt.idBatiment))!;
    const lignes = types
      .filter((t) => {
        const target = normalize(t.appliqueA);
        return !batimentNames.has(target) || target === normalize(batiment.nom);
      })
      .map((t) => ({ nom: t.nom, montant: t.montantMensuel }));
    const totalDu = lignes.reduce((sum, l) => sum + l.montant, 0);
    if (totalDu <= 0) continue;

    try {
      const res = await Charge.updateOne(
        { idAppartement: apt._id, periode },
        {
          $setOnInsert: {
            idResidence: resId,
            idBatiment: apt.idBatiment,
            idAppartement: apt._id,
            idUser: owner._id,
            periode,
            lignes,
            logement: `Appt ${apt.nom} (${batiment.nom})`,
            resident: `${owner.prenom} ${owner.nom}`,
            telephone: owner.telephone,
            moisImpayes: 1,
            totalDu,
            dernierReglement: "—",
            statut: "impaye",
          },
        },
        { upsert: true },
      );
      if (res.upsertedCount > 0) created++;
      else skipped++;
    } catch (err) {
      // A concurrent generation created it first.
      if (isDuplicateKeyError(err)) skipped++;
      else throw err;
    }
  }

  return { generated: created, dejaExistants: skipped, sansProprietaire, periode, libelle: periodeLabel(periode) };
}

export async function updateDepense(
  idResidence: string,
  id: string,
  input: Partial<{
    montant: number;
    categorie: string;
    fournisseur: string;
    description: string;
    date: string;
    service: string;
    periode: string;
    echeance: string;
    statut: "Payée" | "À payer" | "En retard" | "En attente";
  }>,
) {
  const depense = await Depense.findOne({ _id: id, idResidence });
  if (!depense) throw new AppError(404, "Dépense ou facture introuvable");
  if (input.montant !== undefined) depense.montant = input.montant;
  if (input.categorie !== undefined) depense.categorie = input.categorie;
  if (input.fournisseur !== undefined) depense.fournisseur = input.fournisseur;
  if (input.description !== undefined) depense.description = input.description;
  if (input.date !== undefined) depense.date = input.date;
  if (input.service !== undefined) depense.service = input.service;
  if (input.periode !== undefined) depense.periode = input.periode;
  if (input.echeance !== undefined) depense.echeance = input.echeance;
  if (input.statut !== undefined) depense.statut = input.statut;
  await depense.save();
  return depense.toJSON();
}

export async function deleteDepense(idResidence: string, id: string) {
  const depense = await Depense.findOneAndDelete({ _id: id, idResidence });
  if (!depense) throw new AppError(404, "Dépense ou facture introuvable");
  return { ok: true };
}

async function findScopedCharge(idResidence: string, id: string, idBatiment?: string): Promise<ChargeDocument> {
  const charge = await Charge.findOne(trusted({ _id: oid(id), ...chargeScope(idResidence, idBatiment) }));
  if (!charge) throw new AppError(404, "Charge introuvable ou en dehors de votre périmètre");
  return charge;
}

export async function updateCharge(
  idResidence: string,
  id: string,
  input: Partial<{
    totalDu: number;
    statut: "impaye" | "paye";
    logement: string;
    resident: string;
    telephone: string;
  }>,
  idBatiment?: string,
) {
  const charge = await findScopedCharge(idResidence, id, idBatiment);
  if (input.totalDu !== undefined) charge.totalDu = input.totalDu;
  if (input.statut !== undefined) {
    charge.statut = input.statut;
    if (input.statut === "paye" && !charge.datePaiement) charge.datePaiement = new Date();
  }
  if (input.logement !== undefined) charge.logement = input.logement;
  if (input.resident !== undefined) charge.resident = input.resident;
  if (input.telephone !== undefined) charge.telephone = input.telephone;
  await charge.save();
  return charge.toJSON();
}

export async function deleteCharge(idResidence: string, id: string, idBatiment?: string) {
  const charge = await findScopedCharge(idResidence, id, idBatiment);
  await charge.deleteOne();
  return { ok: true, charge: charge.toJSON() };
}

// What a resident sees on the mobile app: their own dues and payments.
export async function chargesForResident(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw new AppError(404, "Résident introuvable");
  const or: Record<string, unknown>[] = [{ idUser: user._id }];
  if (user.idAppartement) or.push({ idAppartement: user.idAppartement, idUser: null });
  const charges = await Charge.find(trusted({ idResidence: user.idResidence, $or: or })).sort({ periode: -1, createdAt: -1 }).limit(120);

  const items = charges.map((c) => ({
    id: String(c._id),
    periode: c.periode ?? null,
    libelle: c.periode ? `Charges de ${periodeLabel(c.periode)}` : "Paiement",
    lignes: c.lignes ?? [],
    montant: c.totalDu,
    statut: c.statut,
    datePaiement: c.datePaiement?.toISOString() ?? null,
    modePaiement: c.modePaiement ?? null,
    reference: c.reference ?? null,
    createdAt: c.createdAt?.toISOString(),
  }));
  const totalDu = items.filter((i) => i.statut === "impaye").reduce((s, i) => s + i.montant, 0);
  const totalPaye = items.filter((i) => i.statut === "paye").reduce((s, i) => s + i.montant, 0);
  return { totalDu, totalPaye, charges: items };
}
