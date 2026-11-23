import type { AbonnementCible } from "../models/Abonnement";
import { Abonnement } from "../models/Abonnement";
import { Admin } from "../models/Admin";
import * as abonnementService from "../services/abonnement.service";
import { audit } from "../services/audit.service";
import { asyncHandler } from "../utils/AppError";
import { formatMontant, idOf } from "../utils/format";

const who = async (idAdmin: string) => {
  const a = await Admin.findById(idAdmin);
  return { name: a ? `${a.prenom} ${a.nom}` : idAdmin, idResidence: a?.idResidence ? String(a.idResidence) : null };
};
const day = (d: Date | string) => new Date(d).toLocaleDateString("fr-FR");

export const listPlans = asyncHandler(async (req, res) => {
  const cible = typeof req.query.cible === "string" ? (req.query.cible as AbonnementCible) : undefined;
  res.status(200).json({ ok: true, abonnements: await abonnementService.listPlans(cible) });
});

export const createPlan = asyncHandler(async (req, res) => {
  const abonnement = await abonnementService.createPlan(
    req.body as { nom: string; prix: number; duree: number; cible?: AbonnementCible },
  );
  await audit(req, {
    action: "plan.create",
    targetType: "Abonnement",
    targetId: idOf(abonnement),
    summary: `Formule créée : ${req.body.nom} — ${formatMontant(req.body.prix)} / ${req.body.duree} mois`,
  });
  res.status(201).json({ ok: true, abonnement });
});

export const listAdmins = asyncHandler(async (req, res) => {
  res.status(200).json({ ok: true, admins: await abonnementService.listAdminsWithSubscriptions() });
});

export const listSousAdmins = asyncHandler(async (req, res) => {
  res.status(200).json({ ok: true, sousAdmins: await abonnementService.listSousAdminsWithSubscriptions(req.user) });
});

export const getSousAdminKPIs = asyncHandler(async (req, res) => {
  res.status(200).json({ ok: true, kpis: await abonnementService.getSousAdminKPIs(req.user) });
});

export const createSouscription = asyncHandler(async (req, res) => {
  const souscription = await abonnementService.createSouscription(
    req.body as { idAdmin: string; idAbonnement: string; debut: Date; statutPaiement: boolean },
    req.user,
  );
  const target = await who(req.body.idAdmin);
  await audit(req, {
    action: "souscription.create",
    targetType: "AbonnementUser",
    targetId: souscription.id,
    idResidence: target.idResidence,
    summary: `Abonnement « ${souscription.abonnement?.nom ?? ""} » attribué à ${target.name} du ${day(souscription.debut)} au ${day(souscription.fin)} (${souscription.statutPaiement ? "payé" : "non payé"})`,
  });
  res.status(201).json({ ok: true, souscription });
});

export const setPaymentStatus = asyncHandler(async (req, res) => {
  const { statutPaiement } = req.body as { statutPaiement: boolean };
  const souscription = await abonnementService.setPaymentStatus(req.params.id as string, statutPaiement, req.user);
  const target = await who(souscription.idAdmin);
  await audit(req, {
    action: "souscription.paiement",
    targetType: "AbonnementUser",
    targetId: req.params.id as string,
    idResidence: target.idResidence,
    summary: `Abonnement de ${target.name} marqué ${statutPaiement ? "payé" : "non payé"}`,
  });
  res.status(200).json({ ok: true, souscription });
});

export const updatePlan = asyncHandler(async (req, res) => {
  const abonnement = await abonnementService.updatePlan(req.params.id as string, req.body);
  await audit(req, {
    action: "plan.update",
    targetType: "Abonnement",
    targetId: req.params.id as string,
    summary: `Formule modifiée : ${abonnement.nom}`,
    details: { changes: req.body },
  });
  res.status(200).json({ ok: true, abonnement });
});

export const deletePlan = asyncHandler(async (req, res) => {
  const plan = await Abonnement.findById(req.params.id);
  await abonnementService.deletePlan(req.params.id as string);
  await audit(req, { action: "plan.delete", targetType: "Abonnement", targetId: req.params.id as string, summary: `Formule supprimée : ${plan?.nom ?? req.params.id}` });
  res.status(200).json({ ok: true });
});

export const deleteSouscription = asyncHandler(async (req, res) => {
  await abonnementService.deleteSouscription(req.params.id as string, req.user);
  await audit(req, { action: "souscription.delete", targetType: "AbonnementUser", targetId: req.params.id as string, summary: "Abonnement supprimé" });
  res.status(200).json({ ok: true });
});
