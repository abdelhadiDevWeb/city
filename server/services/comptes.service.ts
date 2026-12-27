import mongoose from "mongoose";
import { Charge } from "../models/Charge";
import { ConfigResidence } from "../models/ConfigResidence";
import { Depense, type DepenseDocument } from "../models/Depense";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import { round2 } from "../utils/format";
import { trustedFilter } from "../utils/mongo";
import { heureAlger } from "./automatisation.service";

// "Where does my money go?": one month of the residence's accounts, for its residents.
// Totals and categories only: no resident, supplier or invoice is named.

const HOUR = 3_600_000;

// The month an expense was paid in: recorded since this page exists, else its own date.
export function moisDepense(d: Pick<DepenseDocument, "payeLe" | "date" | "createdAt">): string {
  if (d.payeLe) return heureAlger(d.payeLe).periode;
  const fr = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(d.date ?? "");
  if (fr) return `${fr[3]}-${fr[2]!.padStart(2, "0")}`;
  const iso = /^\s*(\d{4}-\d{2})-\d{2}/.exec(d.date ?? "");
  return iso ? iso[1]! : heureAlger(d.createdAt).periode;
}

export async function comptesPourResident(userId: string, demande?: string) {
  const user = await User.findById(userId, { idResidence: 1 });
  if (!user?.idResidence) throw new AppError(403, "Aucune résidence attribuée");
  const periode = demande ?? heureAlger().periode;

  const config = await ConfigResidence.findOne({ idResidence: user.idResidence }, { "automatisation.comptesVisibles": 1 });
  if (!config?.automatisation?.comptesVisibles) return { visible: false as const, periode };

  const [y, m] = periode.split("-").map(Number);
  const debut = new Date(Date.UTC(y!, m! - 1, 1) - HOUR);
  const fin = new Date(Date.UTC(y!, m!, 1) - HOUR);
  const [recettes, depenses] = await Promise.all([
    Charge.aggregate<{ total: number }>([
      { $match: { idResidence: new mongoose.Types.ObjectId(String(user.idResidence)), statut: "paye", datePaiement: { $gte: debut, $lt: fin } } },
      { $group: { _id: null, total: { $sum: "$totalDu" } } },
    ]),
    Depense.find(trustedFilter({ idResidence: user.idResidence, statut: "Payée" as const })),
  ]);

  const parCategorie = new Map<string, number>();
  for (const d of depenses) {
    if (moisDepense(d) !== periode) continue;
    const nom = (d.typeDepense === "facture" ? d.service || d.categorie : d.categorie) || "Divers";
    parCategorie.set(nom, round2((parCategorie.get(nom) ?? 0) + d.montant));
  }
  const categories = [...parCategorie].map(([nom, montant]) => ({ nom, montant })).sort((a, b) => b.montant - a.montant);
  return {
    visible: true as const,
    periode,
    recettes: round2(recettes[0]?.total ?? 0),
    depenses: round2(categories.reduce((sum, c) => sum + c.montant, 0)),
    categories,
  };
}
