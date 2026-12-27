import mongoose from "mongoose";
import { Appartement } from "../models/Appartement";
import { Batiment } from "../models/Batiment";
import { Charge } from "../models/Charge";
import { Depense } from "../models/Depense";
import { Incident } from "../models/Incident";
import { Residence } from "../models/Residence";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { round2 } from "../utils/format";
import { currentPhones, periodeLabel } from "./finances.service";
import { visibleToScope, type StaffScope } from "./scope.service";
import { trustedFilter } from "../utils/mongo";

export const RAPPORT_TYPES = ["paiements", "impayes", "depenses", "residents", "incidents", "synthese"] as const;
export type RapportType = (typeof RAPPORT_TYPES)[number];

type Row = Record<string, string | number | null | undefined>;

const trusted = trustedFilter;
const oid = (id: string) => new mongoose.Types.ObjectId(id);
const fr = (d?: Date | null) => (d ? d.toLocaleDateString("fr-FR") : "");

// A cell starting with = + - @ (or a tab/CR) would run as a formula in Excel: prefix it.
function cell(value: Row[string]): string {
  // Numbers are safe as they are; French Excel only reads "3500,5" as a number.
  if (typeof value === "number") return String(value).replace(".", ",");
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Semicolon-separated with a BOM: opens correctly in Excel set to French.
export function toCsv(rows: Row[], headers?: string[]): string {
  const cols = headers ?? (rows[0] ? Object.keys(rows[0]) : []);
  const lines = [cols.map(cell).join(";"), ...rows.map((r) => cols.map((c) => cell(r[c])).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

function chargeFilter(scope: StaffScope, extra: Record<string, unknown>) {
  const f: Record<string, unknown> = { idResidence: oid(scope.idResidence), ...extra };
  if (scope.idBatiment) f.idBatiment = oid(scope.idBatiment);
  return trusted(f);
}

export async function buildRapport(scope: StaffScope, type: RapportType, range: { from?: Date; to?: Date }) {
  const dateRange: Record<string, Date> = {};
  if (range.from) dateRange.$gte = range.from;
  if (range.to) dateRange.$lte = new Date(range.to.getTime() + 86_399_999);
  const inRange = Object.keys(dateRange).length ? dateRange : undefined;

  switch (type) {
    case "paiements": {
      const rows = await Charge.find(chargeFilter(scope, { statut: "paye", ...(inRange ? { datePaiement: inRange } : {}) })).sort({ datePaiement: -1 });
      const phoneOf = await currentPhones(rows);
      return rows.map((c) => ({
        Date: fr(c.datePaiement),
        Période: (c.periode ?? c.acomptePeriode) ? periodeLabel((c.periode ?? c.acomptePeriode)!) : "",
        Logement: c.logement,
        Résident: c.resident,
        Téléphone: phoneOf(c),
        "Montant (DZD)": c.totalDu,
        Mode: c.modePaiement ?? "",
        Référence: c.reference ?? "",
        "Encaissé par": c.encaissePar ?? "",
      }));
    }
    case "impayes": {
      const rows = await Charge.find(chargeFilter(scope, { statut: "impaye" })).sort({ periode: 1, logement: 1 });
      const phoneOf = await currentPhones(rows);
      return rows.map((c) => ({
        Période: (c.periode ?? c.acomptePeriode) ? periodeLabel((c.periode ?? c.acomptePeriode)!) : "",
        Logement: c.logement,
        Résident: c.resident,
        Téléphone: phoneOf(c),
        "Montant dû (DZD)": c.totalDu,
        Détail: (c.lignes ?? []).map((l) => `${l.nom} ${l.montant}`).join(" + ") + (c.dejaPaye ? ` - déjà payé ${c.dejaPaye}` : ""),
        "Émis le": fr(c.createdAt),
      }));
    }
    case "depenses": {
      const rows = await Depense.find(trusted({ idResidence: oid(scope.idResidence), ...(inRange ? { createdAt: inRange } : {}) })).sort({ createdAt: -1 });
      return rows.map((d) => ({
        Date: d.date,
        Type: d.typeDepense === "facture" ? "Facture" : "Dépense",
        Catégorie: d.categorie,
        Fournisseur: d.fournisseur,
        Service: d.service,
        Description: d.description,
        Statut: d.statut,
        Échéance: d.echeance,
        "Montant (DZD)": d.montant,
      }));
    }
    case "residents": {
      const userFilter: Record<string, unknown> = { idResidence: oid(scope.idResidence) };
      if (scope.idBatiment) userFilter.idBatiment = oid(scope.idBatiment);
      const users = await User.find(userFilter).sort({ nom: 1 });
      const [bats, apts] = await Promise.all([
        Batiment.find({ idResidence: oid(scope.idResidence) }),
        Appartement.find({ idProprietaire: trusted({ $in: users.map((u) => u._id) }) }),
      ]);
      const batNom = new Map(bats.map((b) => [String(b._id), b.nom]));
      const aptOf = new Map(apts.map((a) => [String(a.idProprietaire), a]));
      return users.map((u) => {
        const apt = aptOf.get(String(u._id));
        return {
          Nom: u.nom,
          Prénom: u.prenom,
          Email: u.email,
          Téléphone: u.telephone,
          Bâtiment: u.idBatiment ? batNom.get(String(u.idBatiment)) ?? "" : "",
          Étage: apt?.etage ?? "",
          Appartement: apt?.nom ?? "",
          "Inscrit le": fr(u.createdAt),
        };
      });
    }
    case "incidents": {
      const filter = visibleToScope(scope) as Record<string, unknown>;
      const rows = await Incident.find(trusted({ ...filter, ...(inRange ? { createdAt: inRange } : {}) })).sort({ createdAt: -1 });
      return rows.map((i) => ({
        "Signalé le": i.signaleLe,
        Titre: i.titre,
        Lieu: i.lieu,
        Priorité: i.priorite,
        Statut: i.statut,
        Prestataire: i.prestataire,
        "Signalé par": i.signalePar,
        "Clôturé le": i.clotureLe ?? "",
        "Coût (DZD)": i.cout,
      }));
    }
    case "synthese": {
      const [charges, depenses, residence] = await Promise.all([
        Charge.find(chargeFilter(scope, {})),
        Depense.find({ idResidence: oid(scope.idResidence) }),
        Residence.findById(scope.idResidence),
      ]);
      const sum = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0));
      const encaisse = sum(charges.filter((c) => c.statut === "paye").map((c) => c.totalDu));
      const impaye = sum(charges.filter((c) => c.statut === "impaye").map((c) => c.totalDu));
      const depPayees = sum(depenses.filter((d) => d.statut === "Payée").map((d) => d.montant));
      const depAPayer = sum(depenses.filter((d) => d.statut !== "Payée").map((d) => d.montant));
      return [
        { Indicateur: "Résidence", Valeur: residence?.nom ?? "" },
        { Indicateur: "Édité le", Valeur: fr(new Date()) },
        { Indicateur: "Charges encaissées (DZD)", Valeur: encaisse },
        { Indicateur: "Charges impayées (DZD)", Valeur: impaye },
        { Indicateur: "Taux de recouvrement", Valeur: encaisse + impaye > 0 ? `${Math.round((encaisse / (encaisse + impaye)) * 100)} %` : "—" },
        { Indicateur: "Dépenses payées (DZD)", Valeur: depPayees },
        { Indicateur: "Dépenses à payer (DZD)", Valeur: depAPayer },
        { Indicateur: "Solde de trésorerie (DZD)", Valeur: round2(encaisse - depPayees) },
      ];
    }
    default:
      throw new AppError(400, "Type de rapport inconnu");
  }
}
