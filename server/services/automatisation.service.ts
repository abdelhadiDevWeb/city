import mongoose from "mongoose";
import { httpLogger } from "../middleware/logger";
import { Admin } from "../models/Admin";
import { AuditLog } from "../models/AuditLog";
import { Charge } from "../models/Charge";
import { ConfigResidence, type Automatisation } from "../models/ConfigResidence";
import { User } from "../models/User";
import { round2 } from "../utils/format";
import { trustedFilter } from "../utils/mongo";
import { isAccountActive } from "./accountStatus.service";
import { notifyRappel } from "./chargeNotices.service";
import { genererCharges } from "./finances.service";

// Monthly charges and reminders that go out by themselves. Everything here is safe to run twice:
// a flat is billed once per month (unique index) and a debt is reminded once (`rappelLe`).

const log = httpLogger.logger;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Algeria is UTC+1 all year; the server may run in another time zone.
export function heureAlger(now = new Date()): { periode: string; jour: number; heure: number } {
  const d = new Date(now.getTime() + HOUR);
  return { periode: d.toISOString().slice(0, 7), jour: d.getUTCDate(), heure: d.getUTCHours() };
}

function moisSuivant(periode: string): string {
  const [y, m] = periode.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 7);
}

type Reglage = Pick<Automatisation, "chargesAuto" | "jourCharges" | "dernierePeriodeAuto">;

export function chargesAEnvoyer(auto: Reglage, now = new Date()): boolean {
  const { periode, jour } = heureAlger(now);
  return auto.chargesAuto && jour >= auto.jourCharges && (auto.dernierePeriodeAuto ?? "") < periode;
}

// "2027-01-05": the day the next charges will go out, or null when switched off.
export function prochainEnvoi(auto: Reglage, now = new Date()): string | null {
  if (!auto.chargesAuto) return null;
  const { periode } = heureAlger(now);
  const mois = (auto.dernierePeriodeAuto ?? "") >= periode ? moisSuivant(periode) : periode;
  return `${mois}-${String(auto.jourCharges).padStart(2, "0")}`;
}

// When the chosen day has already passed, the first automatic charges are next month's:
// saving a setting must not bill everyone on the spot.
export function dernierePeriodeApres(avant: Reglage, chargesAuto: boolean, jourCharges: number, now = new Date()): string | undefined {
  const { periode, jour } = heureAlger(now);
  const change = chargesAuto && (!avant.chargesAuto || avant.jourCharges !== jourCharges);
  return change && jour >= jourCharges ? periode : avant.dernierePeriodeAuto;
}

async function journaliser(idResidence: mongoose.Types.ObjectId, action: string, summary: string) {
  await AuditLog.create({ idResidence, actorId: "system", actorRole: "system", actorName: "Automatique", action, targetType: "Charge", summary });
}

async function envoyerCharges(idResidence: mongoose.Types.ObjectId, now: Date) {
  const { periode } = heureAlger(now);
  const res = await genererCharges(String(idResidence), periode);
  // Marked once done, so an interrupted run is finished by the next one.
  await ConfigResidence.updateOne({ idResidence }, { $set: { "automatisation.dernierePeriodeAuto": periode } });
  await journaliser(idResidence, "charges.generer", `Appel de charges ${res.libelle} : ${res.generated} créé(s), ${res.dejaExistants} déjà existant(s)`);
}

async function envoyerRappels(idResidence: mongoose.Types.ObjectId, rappelJours: number, now: Date) {
  const enRetard = await Charge.find(
    trustedFilter({ idResidence, statut: "impaye" as const, idUser: { $ne: null }, rappelLe: null, createdAt: { $lte: new Date(now.getTime() - rappelJours * DAY) } }),
    { idUser: 1 },
  );
  const comptes = new Set((await User.find(trustedFilter({ _id: { $in: enRetard.map((c) => c.idUser) } }), { _id: 1 })).map((u) => String(u._id)));

  const aPrevenir = new Set<string>();
  for (const c of enRetard) {
    if (!comptes.has(String(c.idUser))) continue;
    // Claimed one by one: if two servers run this together, only one of them sends the reminder.
    const { modifiedCount } = await Charge.updateOne(trustedFilter({ _id: c._id, statut: "impaye" as const, rappelLe: null }), { $set: { rappelLe: now } });
    if (modifiedCount) aPrevenir.add(String(c.idUser));
  }

  // One reminder per resident, with everything they owe, however many months are late.
  for (const idUser of aPrevenir) {
    const dettes = await Charge.find({ idResidence, idUser, statut: "impaye" }, { totalDu: 1 });
    notifyRappel(String(idResidence), idUser, now, round2(dettes.reduce((sum, c) => sum + c.totalDu, 0)));
  }
  if (aPrevenir.size) await journaliser(idResidence, "charges.rappel", `Rappel de paiement envoyé à ${aPrevenir.size} résident(s)`);
}

export async function lancerAutomatisations(now = new Date()): Promise<void> {
  // Nobody wants a payment reminder in the middle of the night.
  const { heure } = heureAlger(now);
  if (heure < 9 || heure >= 20) return;

  const configs = await ConfigResidence.find(
    trustedFilter({ $or: [{ "automatisation.chargesAuto": true }, { "automatisation.rappelAuto": true }] }),
  );
  for (const { idResidence, automatisation: auto } of configs) {
    try {
      // Same rule as for the staff: without a paid subscription, nothing is managed.
      const admin = await Admin.findOne({ role: "admin", idResidence });
      if (!admin || !(await isAccountActive(admin))) continue;
      if (chargesAEnvoyer(auto, now)) {
        // Refused when no charge type is active; the reminders must still go out.
        await envoyerCharges(idResidence, now).catch((err) => log.warn({ err, idResidence }, "automatic charges not sent"));
      }
      if (auto.rappelAuto) await envoyerRappels(idResidence, auto.rappelJours, now);
    } catch (err) {
      log.error({ err, idResidence }, "automation failed");
    }
  }
}

let enCours = false;

export function demarrerAutomatisations(): void {
  const tour = async () => {
    if (enCours) return;
    enCours = true;
    try {
      await lancerAutomatisations();
    } catch (err) {
      log.error({ err }, "automation run failed");
    } finally {
      enCours = false;
    }
  };
  void tour();
  setInterval(() => void tour(), HOUR / 2).unref();
}
