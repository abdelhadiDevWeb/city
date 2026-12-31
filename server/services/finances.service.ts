import mongoose from "mongoose";
import { Appartement } from "../models/Appartement";
import { Batiment } from "../models/Batiment";
import { Charge, type ChargeDocument } from "../models/Charge";
import { ConfigResidence } from "../models/ConfigResidence";
import { Depense } from "../models/Depense";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { chargeAppliesTo, formatMontant, round2, statutFacture } from "../utils/format";
import { isDuplicateKeyError, trustedFilter } from "../utils/mongo";
import { notifyNouvellesCharges, notifyPaiement } from "./chargeNotices.service";

const trusted = trustedFilter;
const oid = (id: string) => new mongoose.Types.ObjectId(id);

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// "2026-11" → "novembre 2026"
export function periodeLabel(periode: string): string {
  const [y, m] = periode.split("-").map(Number);
  return `${MOIS[(m ?? 1) - 1]} ${y}`;
}

// "2026-11" → "de novembre 2026", "2026-10" → "d'octobre 2026"
export function dePeriode(periode: string): string {
  const label = periodeLabel(periode);
  return /^[aeiou]/.test(label) ? `d'${label}` : `de ${label}`;
}

// Charges of a sub-admin are limited to their building.
function chargeScope(idResidence: string, idBatiment?: string): Record<string, unknown> {
  const filter: Record<string, unknown> = { idResidence: oid(idResidence) };
  if (idBatiment) filter.idBatiment = oid(idBatiment);
  return filter;
}

// Reminders must reach the owner today, not the number they had when the month was billed.
export async function currentPhones(charges: ChargeDocument[]): Promise<(c: ChargeDocument) => string> {
  const owners = await User.find(trusted({ _id: { $in: charges.flatMap((c) => (c.idUser ? [c.idUser] : [])) } })).select("telephone");
  return phonesFrom(owners);
}

function phonesFrom(owners: { _id: unknown; telephone: string }[]): (c: ChargeDocument) => string {
  const byOwner = new Map(owners.map((u) => [String(u._id), u.telephone]));
  return (c) => (c.idUser && byOwner.get(String(c.idUser))) || c.telephone;
}

const MODES_CARTE = ["Edahabia", "CIB"];
const DERNIERS_PAIEMENTS = 6;

function paiementJson(c: ChargeDocument, phoneOf: (c: ChargeDocument) => string) {
  return {
    id: String(c._id),
    date: c.datePaiement ? new Date(c.datePaiement).toLocaleDateString("fr-FR") : "Récemment",
    dateIso: c.datePaiement ? c.datePaiement.toISOString() : c.createdAt?.toISOString(),
    logement: c.logement,
    resident: c.resident,
    telephone: phoneOf(c),
    periode: c.periode ?? c.acomptePeriode ?? null,
    acompte: !!c.idChargeSource,
    mode: c.modePaiement ?? "Non précisé",
    reference: c.reference ?? `REF-${String(c._id).slice(-6)}`,
    montant: c.totalDu,
    encaissePar: c.encaissePar ?? "Syndic",
  };
}

// Payments pile up every month, so they are never all sent: the page asks for them one screen
// at a time. `debut` and `fin` are days in Algeria ("2026-11-01"), both included.
export type FiltrePaiements = { page: number; limite: number; recherche?: string; mode?: "carte" | "autre"; debut?: string; fin?: string };

const jourAlger = (jour: string, plusJours = 0) => new Date(Date.parse(`${jour}T00:00:00+01:00`) + plusJours * 86_400_000);

export async function listPaiements(idResidence: string, idBatiment: string | undefined, f: FiltrePaiements) {
  const filter: Record<string, unknown> = { ...chargeScope(idResidence, idBatiment), statut: "paye" };
  if (f.mode) filter.modePaiement = f.mode === "carte" ? { $in: MODES_CARTE } : { $nin: MODES_CARTE };
  if (f.debut || f.fin) filter.datePaiement = { ...(f.debut ? { $gte: jourAlger(f.debut) } : {}), ...(f.fin ? { $lt: jourAlger(f.fin, 1) } : {}) };
  if (f.recherche) {
    const contient = { $regex: f.recherche.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = ["logement", "resident", "reference", "modePaiement"].map((champ) => ({ [champ]: contient }));
  }
  const where = trusted(filter);
  const [rows, total] = await Promise.all([
    Charge.find(where).sort({ datePaiement: -1, _id: -1 }).skip(f.page * f.limite).limit(f.limite).lean<ChargeDocument[]>(),
    Charge.countDocuments(where),
  ]);
  const phoneOf = await currentPhones(rows);
  return { paiements: rows.map((c) => paiementJson(c, phoneOf)), total };
}

// Everything collected so far, and how this month is going, counted by the database.
async function bilanPaiements(scope: Record<string, unknown>, impayes: ChargeDocument[]) {
  const periode = new Date(Date.now() + 3_600_000).toISOString().slice(0, 7); // Algeria is UTC+1 all year
  const debutMois = jourAlger(`${periode}-01`);
  const montantSi = (condition: unknown) => ({ $sum: { $cond: [condition, "$totalDu", 0] } });
  const [[totaux], reglesCeMois] = await Promise.all([
    Charge.aggregate<{ encaisse: number; nombre: number; parCarte: number; recu: number }>([
      { $match: { ...scope, statut: "paye" } },
      {
        $group: {
          _id: null,
          encaisse: { $sum: "$totalDu" },
          nombre: { $sum: 1 },
          parCarte: { $sum: { $cond: [{ $in: [{ $ifNull: ["$modePaiement", ""] }, MODES_CARTE] }, 1, 0] } },
          recu: montantSi({ $gte: [{ $ifNull: ["$datePaiement", "$createdAt"] }, debutMois] }),
        },
      },
    ]),
    Charge.find(trusted({ ...scope, statut: "paye", $or: [{ periode }, { acomptePeriode: periode }] }), { logement: 1, resident: 1 }).lean(),
  ]);
  // A part payment leaves the rest unpaid, so that flat still owes for the month.
  const logement = (c: { logement: string; resident: string }) => `${c.logement}|${c.resident}`;
  const dus = new Set(impayes.filter((c) => (c.periode ?? c.acomptePeriode) === periode).map(logement));
  const factures = new Set([...dus, ...reglesCeMois.map(logement)]);
  return {
    totaux: { encaisse: round2(totaux?.encaisse ?? 0), nombre: totaux?.nombre ?? 0, parCarte: totaux?.parCarte ?? 0 },
    mois: { recu: round2(totaux?.recu ?? 0), logements: factures.size, payes: factures.size - dus.size },
  };
}

export async function getFinances(idResidence: string, idBatiment?: string) {
  const scope = chargeScope(idResidence, idBatiment);
  const [dettes, derniers, allDepenses] = await Promise.all([
    Charge.find({ ...scope, statut: "impaye" }).sort({ createdAt: -1 }).lean<ChargeDocument[]>(),
    listPaiements(idResidence, idBatiment, { page: 0, limite: DERNIERS_PAIEMENTS }),
    Depense.find({ idResidence: oid(idResidence) }).sort({ createdAt: -1 }),
  ]);
  const [bilan, phoneOf] = await Promise.all([bilanPaiements(scope, dettes), currentPhones(dettes)]);

  // Arrears per flat = number of its unpaid months (computed, not stored on one row).
  const unpaidMonthsByFlat = new Map<string, number>();
  for (const c of dettes) {
    if (!c.idAppartement) continue;
    const key = String(c.idAppartement);
    unpaidMonthsByFlat.set(key, (unpaidMonthsByFlat.get(key) ?? 0) + 1);
  }

  const impayes = dettes.map((c) => ({
    id: String(c._id),
    logement: c.logement,
    resident: c.resident,
    telephone: phoneOf(c),
    periode: c.periode ?? c.acomptePeriode ?? null,
    lignes: c.lignes ?? [],
    dejaPaye: c.dejaPaye ?? 0,
    moisImpayes: c.idAppartement ? unpaidMonthsByFlat.get(String(c.idAppartement)) ?? 1 : c.moisImpayes,
    dernierReglement: c.dernierReglement,
    totalDu: c.totalDu,
    idUser: c.idUser ? String(c.idUser) : null,
    createdAt: c.createdAt?.toISOString(),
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
      statut: statutFacture(d.statut, d.echeance) as "Payée" | "À payer" | "En retard",
      montant: d.montant,
    }));

  return { impayes, derniersPaiements: derniers.paiements, ...bilan, depenses: depensesList, factures: facturesList };
}

export async function encaisser(
  idResidence: string,
  chargeId: string,
  input: { modePaiement?: string; reference?: string; encaissePar?: string },
  idBatiment?: string,
) {
  const filter = { _id: oid(chargeId), ...chargeScope(idResidence, idBatiment) };
  // Checked and paid in one step, so two cashiers clicking together can't both collect it.
  const charge = await Charge.findOneAndUpdate(
    trusted({ ...filter, statut: "impaye" }),
    {
      $set: {
        statut: "paye",
        moisImpayes: 0,
        datePaiement: new Date(),
        modePaiement: input.modePaiement || "Espèces",
        reference: input.reference || `ENC-${Date.now().toString(36).toUpperCase()}`,
        dernierReglement: new Date().toLocaleDateString("fr-FR"),
        ...(input.encaissePar ? { encaissePar: input.encaissePar } : {}),
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!charge) {
    if (await Charge.exists(trusted(filter))) throw new AppError(409, "Cette charge est déjà réglée");
    throw new AppError(404, "Charge introuvable ou en dehors de votre périmètre");
  }

  await notifyPaiement(charge, charge.totalDu);
  return charge.toJSON();
}

export type Part = { montant: number; reste: number };

// Shares an amount between debts, in the order given: each one is paid in full before the next.
export function repartir(dettes: number[], montant: number): Part[] {
  let left = round2(montant);
  return dettes.map((du) => {
    const part = round2(Math.min(du, left));
    left = round2(left - part);
    return { montant: part, reste: round2(du - part) };
  });
}

const moisDe = (c: ChargeDocument) => c.periode ?? c.acomptePeriode ?? c.createdAt.toISOString().slice(0, 7);

// One payment from a resident towards what they owe, oldest month first. When it does not cover a
// month, that month stays unpaid for the rest and the part received is recorded as its own payment.
export async function reglerDettes(
  idResidence: string,
  input: { idCharges: string[]; montant: number; modePaiement: string; reference?: string; encaissePar?: string },
  idBatiment?: string,
) {
  const dettes = await Charge.find(trusted({ _id: { $in: input.idCharges.map(oid) }, ...chargeScope(idResidence, idBatiment) }));
  if (dettes.length !== input.idCharges.length) throw new AppError(404, "Charge introuvable ou en dehors de votre périmètre");
  const perime = () => new AppError(409, "Cette dette vient de changer. Actualisez la page et réessayez.");
  if (dettes.some((c) => c.statut !== "impaye")) throw perime();
  if (new Set(dettes.map((c) => `${c.idUser}|${c.logement}`)).size > 1) {
    throw new AppError(400, "Un paiement ne peut concerner qu'un seul résident et son logement");
  }
  const total = round2(dettes.reduce((sum, c) => sum + c.totalDu, 0));
  if (input.montant > total) throw new AppError(400, `Le montant dépasse la dette de ${formatMontant(total)}`);

  dettes.sort((a, b) => moisDe(a).localeCompare(moisDe(b)) || a.createdAt.getTime() - b.createdAt.getTime());
  const parts = repartir(dettes.map((c) => c.totalDu), input.montant);

  const now = new Date();
  const recu = {
    statut: "paye" as const,
    moisImpayes: 0,
    modePaiement: input.modePaiement,
    reference: input.reference || `PAY-${now.getTime().toString(36).toUpperCase()}`,
    datePaiement: now,
    dernierReglement: now.toLocaleDateString("fr-FR"),
    encaissePar: input.encaissePar || "Syndic",
  };

  // Each debt is changed only if it is still exactly as read, so two cashiers can't collect it twice.
  // If one changed meanwhile, those already done are put back: the payment is recorded whole or not at all.
  const undo: (() => Promise<unknown>)[] = [];
  const mois: { periode: string | null; montant: number; reste: number }[] = [];
  try {
    for (const [i, dette] of dettes.entries()) {
      const { montant, reste } = parts[i]!;
      if (montant <= 0) continue;
      const before = { totalDu: dette.totalDu, moisImpayes: dette.moisImpayes, dernierReglement: dette.dernierReglement };
      const change = reste > 0 ? { totalDu: reste, dejaPaye: round2((dette.dejaPaye ?? 0) + montant), dernierReglement: recu.dernierReglement } : recu;
      const res = await Charge.updateOne(trusted({ _id: dette._id, statut: "impaye", totalDu: dette.totalDu }), { $set: change }, { runValidators: true });
      if (res.matchedCount === 0) throw perime();
      undo.push(() =>
        Charge.updateOne(
          { _id: dette._id },
          {
            $set: { statut: "impaye", ...before, ...(dette.dejaPaye ? { dejaPaye: dette.dejaPaye } : {}) },
            $unset: { modePaiement: 1, reference: 1, datePaiement: 1, encaissePar: 1, ...(dette.dejaPaye ? {} : { dejaPaye: 1 }) },
          },
        ),
      );
      if (reste > 0) {
        await Charge.create({
          ...recu,
          idResidence: dette.idResidence,
          idBatiment: dette.idBatiment,
          idAppartement: dette.idAppartement,
          idUser: dette.idUser,
          logement: dette.logement,
          resident: dette.resident,
          telephone: dette.telephone,
          totalDu: montant,
          idChargeSource: dette._id,
          acomptePeriode: dette.periode ?? dette.acomptePeriode,
        });
      }
      mois.push({ periode: dette.periode ?? dette.acomptePeriode ?? null, montant, reste });
    }
  } catch (err) {
    for (const back of undo.reverse()) await back();
    throw err;
  }

  await notifyPaiement({ idResidence: dettes[0]!.idResidence, idUser: dettes[0]!.idUser, reference: recu.reference, datePaiement: now }, input.montant);
  return {
    logement: dettes[0]!.logement,
    resident: dettes[0]!.resident,
    montant: round2(input.montant),
    reference: recu.reference,
    resteDu: round2(total - input.montant),
    mois,
  };
}

// Money that settles no recorded debt (see `reglerDettes` for that). When a flat is given, the payment is linked to it and its owner.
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
    reference: input.reference || `PAY-${Date.now().toString(36).toUpperCase()}`,
    datePaiement: new Date(),
    dernierReglement: new Date().toLocaleDateString("fr-FR"),
    encaissePar: input.encaissePar || "Syndic",
  });
  await notifyPaiement(charge, charge.totalDu);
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
    ...(input.statut === "Payée" ? { payeLe: new Date() } : {}),
  });
  return depense.toJSON();
}

export async function payerFacture(idResidence: string, factureId: string) {
  const facture = await Depense.findOne({ _id: factureId, idResidence });
  if (!facture) throw new AppError(404, "Facture introuvable");
  if (facture.statut !== "Payée") facture.payeLe = new Date();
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
  const batimentNames = allBatiments.map((b) => b.nom);

  const appartements = await Appartement.find({ idBatiment: trusted({ $in: batiments.map((b) => b._id) }) });
  const ownerIds = appartements.flatMap((a) => (a.idProprietaire ? [a.idProprietaire] : []));
  const owners = ownerIds.length ? await User.find({ _id: trusted({ $in: ownerIds }) }) : [];
  const ownerById = new Map(owners.map((u) => [String(u._id), u]));
  const batimentById = new Map(batiments.map((b) => [String(b._id), b]));

  let created = 0;
  let skipped = 0;
  let sansProprietaire = 0;
  const nouvelles: { id: string; idUser: string; montant: number }[] = [];

  for (const apt of appartements) {
    const owner = apt.idProprietaire ? ownerById.get(String(apt.idProprietaire)) : undefined;
    // Nobody to bill: no invented names or phone numbers.
    if (!owner) {
      sansProprietaire++;
      continue;
    }
    const batiment = batimentById.get(String(apt.idBatiment))!;
    const lignes = types
      .filter((t) => chargeAppliesTo(t.appliqueA, batiment.nom, batimentNames))
      .map((t) => ({ nom: t.nom, montant: t.montantMensuel }));
    const totalDu = round2(lignes.reduce((sum, l) => sum + l.montant, 0));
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
      if (res.upsertedCount > 0) {
        created++;
        nouvelles.push({ id: String(res.upsertedId), idUser: String(owner._id), montant: totalDu });
      } else skipped++;
    } catch (err) {
      // A concurrent generation created it first.
      if (isDuplicateKeyError(err)) skipped++;
      else throw err;
    }
  }

  notifyNouvellesCharges(idResidence, `Charges ${dePeriode(periode)}`, nouvelles);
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
  if (input.statut !== undefined && input.statut !== depense.statut) {
    depense.statut = input.statut;
    depense.payeLe = input.statut === "Payée" ? new Date() : undefined;
  }
  await depense.save();
  return depense.toJSON();
}

export async function deleteDepense(idResidence: string, id: string) {
  const depense = await Depense.findOneAndDelete({ _id: id, idResidence });
  if (!depense) throw new AppError(404, "Dépense ou facture introuvable");
  return { ok: true, depense };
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
    encaissePar: string;
  }>,
  idBatiment?: string,
) {
  const charge = await findScopedCharge(idResidence, id, idBatiment);
  if (input.totalDu !== undefined) charge.totalDu = input.totalDu;
  const vientDEtrePaye = input.statut === "paye" && charge.statut !== "paye";
  if (input.statut !== undefined && input.statut !== charge.statut) {
    const paye = input.statut === "paye";
    charge.statut = input.statut;
    charge.moisImpayes = paye ? 0 : 1;
    charge.datePaiement = paye ? new Date() : undefined;
    charge.dernierReglement = paye ? new Date().toLocaleDateString("fr-FR") : "—";
    charge.encaissePar = paye ? input.encaissePar : undefined;
    if (!paye) {
      charge.modePaiement = undefined;
      charge.reference = undefined;
    }
  }
  if (input.logement !== undefined) charge.logement = input.logement;
  if (input.resident !== undefined) charge.resident = input.resident;
  if (input.telephone !== undefined) charge.telephone = input.telephone;
  await charge.save();
  if (vientDEtrePaye) await notifyPaiement(charge, charge.totalDu);
  return charge.toJSON();
}

async function retablirDette(acompte: ChargeDocument): Promise<boolean> {
  // Retried: the debt may receive another payment at the same moment.
  for (let essai = 0; essai < 5; essai++) {
    const source = await Charge.findById(acompte.idChargeSource);
    if (!source) return false;
    if (source.statut === "paye") break;
    const res = await Charge.updateOne(trusted({ _id: source._id, statut: "impaye", totalDu: source.totalDu }), {
      $set: { totalDu: round2(source.totalDu + acompte.totalDu), dejaPaye: Math.max(0, round2((source.dejaPaye ?? 0) - acompte.totalDu)) },
    });
    if (res.matchedCount > 0) return true;
  }
  // The rest of the month is already settled: only this part becomes a debt again.
  await Charge.create({
    idResidence: acompte.idResidence,
    idBatiment: acompte.idBatiment,
    idAppartement: acompte.idAppartement,
    idUser: acompte.idUser,
    logement: acompte.logement,
    resident: acompte.resident,
    telephone: acompte.telephone,
    totalDu: acompte.totalDu,
    acomptePeriode: acompte.acomptePeriode,
    moisImpayes: 1,
    dernierReglement: "—",
    statut: "impaye",
  });
  return true;
}

// `attendu` is what the user saw when they clicked: without it, a second click on "delete the payment"
// would find the month unpaid again and erase the bill.
export async function deleteCharge(idResidence: string, id: string, idBatiment?: string, attendu?: string) {
  const charge = await findScopedCharge(idResidence, id, idBatiment);
  const perime = () => new AppError(409, "Cette ligne vient de changer. Actualisez la page et réessayez.");
  if (attendu && attendu !== charge.statut) throw perime();
  // Deleting the payment of a billed month cancels the payment, not the bill: the month is owed again.
  // The bill itself is deleted from the unpaid list.
  if (charge.statut === "paye" && !charge.idChargeSource && (charge.periode || charge.acomptePeriode)) {
    const res = await Charge.updateOne(trusted({ _id: charge._id, statut: "paye" }), {
      $set: { statut: "impaye", moisImpayes: 1, dernierReglement: "—" },
      $unset: { modePaiement: 1, reference: 1, datePaiement: 1, encaissePar: 1 },
    });
    if (res.matchedCount === 0) throw perime();
    return { ok: true, charge: charge.toJSON(), detteRetablie: true };
  }
  const { deletedCount } = await Charge.deleteOne(trusted({ _id: charge._id, statut: charge.statut }));
  if (!deletedCount) throw perime();
  // A cancelled part payment is owed again.
  const detteRetablie = charge.statut === "paye" && !!charge.idChargeSource && (await retablirDette(charge));
  return { ok: true, charge: charge.toJSON(), detteRetablie };
}

function libelleCharge(c: ChargeDocument): string {
  if (c.idChargeSource) return c.acomptePeriode ? `Acompte pour ${periodeLabel(c.acomptePeriode)}` : "Acompte";
  if (c.acomptePeriode) return `Reste ${dePeriode(c.acomptePeriode)}`;
  if (!c.periode) return "Paiement";
  return `${c.dejaPaye ? "Reste" : "Charges"} ${dePeriode(c.periode)}`;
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
    periode: c.periode ?? c.acomptePeriode ?? null,
    libelle: libelleCharge(c),
    lignes: c.lignes ?? [],
    montant: c.totalDu,
    statut: c.statut,
    datePaiement: c.datePaiement?.toISOString() ?? null,
    modePaiement: c.modePaiement ?? null,
    reference: c.reference ?? null,
    logement: c.logement,
    rappelLe: c.rappelLe?.toISOString() ?? null,
    createdAt: c.createdAt?.toISOString(),
  }));
  const totalDu = round2(items.filter((i) => i.statut === "impaye").reduce((s, i) => s + i.montant, 0));
  const totalPaye = round2(items.filter((i) => i.statut === "paye").reduce((s, i) => s + i.montant, 0));
  return { totalDu, totalPaye, charges: items };
}
