import mongoose from "mongoose";
import { Abonnement } from "../models/Abonnement";
import { AbonnementUser } from "../models/AbonnementUser";
import type { AdminDocument } from "../models/Admin";
import { getResidenceDetails } from "./residence.service";
import { trustedFilter } from "../utils/mongo";

// `sanitizeFilter` rejects raw `$` operators in filters; these values are built server-side.
const trusted = trustedFilter;

async function currentPaidSubscription(idAdmin: string) {
  const now = new Date();
  const souscription = await AbonnementUser.findOne({
    idAdmin,
    statutPaiement: true,
    debut: trusted({ $lte: now }),
    fin: trusted({ $gt: now }),
  }).sort({ fin: -1 });
  if (!souscription) return null;
  const plan = await Abonnement.findById(souscription.idAbonnement);
  return { nom: plan?.nom ?? null, debut: souscription.debut, fin: souscription.fin };
}

// What an admin / sub_admin sees after login: his residence, and either all its buildings (admin)
// or only the building he is responsible for (sub_admin).
export async function getEspace(account: AdminDocument) {
  if (!account.idResidence) return { role: account.role, residence: null, admin: null, batiments: [], abonnement: null };

  const estAdmin = account.role === "admin";
  const [details, monAbonnement] = await Promise.all([
    getResidenceDetails(String(account.idResidence)),
    estAdmin ? currentPaidSubscription(account.id as string) : null,
  ]);
  const batiments =
    account.role === "sub_admin" ? details.batiments.filter((b) => b.id === String(account.idBatiment)) : details.batiments;

  return {
    role: account.role,
    residence: details.residence,
    admin: details.admin,
    batiments,
    abonnement: estAdmin || !details.admin ? monAbonnement : await currentPaidSubscription(details.admin.id),
  };
}
