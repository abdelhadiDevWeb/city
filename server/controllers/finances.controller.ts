import { formatMontant, idOf } from "../utils/format";
import { audit } from "../services/audit.service";
import * as financesService from "../services/finances.service";
import { assertResidenceWriter, staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";

// Charges are scoped to the sub-admin's building; expenses and invoices belong to the
// residence and are managed by its admin (sub-admins read them).

export const getFinances = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const data = await financesService.getFinances(scope.idResidence, scope.idBatiment);
  res.status(200).json({ ok: true, ...data });
});

export const listPaiements = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const filtre = req.query as unknown as financesService.FiltrePaiements;
  res.status(200).json({ ok: true, ...(await financesService.listPaiements(scope.idResidence, scope.idBatiment, filtre)) });
});

export const encaisser = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const charge = await financesService.encaisser(
    scope.idResidence,
    req.params.id as string,
    { ...req.body, encaissePar: scope.actorName },
    scope.idBatiment,
  );
  await audit(req, {
    action: "charge.encaisser",
    targetType: "Charge",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: `Encaissement de ${formatMontant(charge.totalDu as number)} — ${charge.logement} (${charge.resident})`,
    details: { mode: charge.modePaiement, reference: charge.reference },
  });
  res.status(200).json({ ok: true, charge });
});

export const createPaiement = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const paiement = await financesService.createPaiement(scope.idResidence, { ...req.body, encaissePar: scope.actorName }, scope.idBatiment);
  await audit(req, {
    action: "paiement.create",
    targetType: "Charge",
    targetId: idOf(paiement),
    idResidence: scope.idResidence,
    summary: `Paiement saisi : ${formatMontant(req.body.montant)} — ${req.body.logement} (${req.body.resident})`,
  });
  res.status(201).json({ ok: true, paiement });
});

export const reglerDettes = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const reglement = await financesService.reglerDettes(scope.idResidence, { ...req.body, encaissePar: scope.actorName }, scope.idBatiment);
  const mois = reglement.mois
    .map((m) => `${m.periode ? financesService.periodeLabel(m.periode) : "dette"}${m.reste > 0 ? ` (reste ${formatMontant(m.reste)})` : ""}`)
    .join(", ");
  await audit(req, {
    action: "paiement.create",
    targetType: "Charge",
    targetId: req.body.idCharges[0],
    idResidence: scope.idResidence,
    summary: `Paiement saisi : ${formatMontant(reglement.montant)} — ${reglement.logement} (${reglement.resident}) — ${mois}`,
    details: { mode: req.body.modePaiement, reference: reglement.reference, resteDu: reglement.resteDu },
  });
  res.status(201).json({ ok: true, reglement });
});

export const createDepense = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const depense = await financesService.createDepense(scope.idResidence, req.body);
  await audit(req, {
    action: "depense.create",
    targetType: "Depense",
    targetId: idOf(depense),
    idResidence: scope.idResidence,
    summary: `${req.body.typeDepense === "facture" ? "Facture" : "Dépense"} ${formatMontant(req.body.montant)} — ${req.body.fournisseur}`,
  });
  res.status(201).json({ ok: true, depense });
});

export const payerFacture = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const facture = await financesService.payerFacture(scope.idResidence, req.params.id as string);
  await audit(req, {
    action: "facture.payer",
    targetType: "Depense",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: `Facture payée : ${formatMontant(facture.montant as number)} — ${facture.fournisseur}`,
  });
  res.status(200).json({ ok: true, facture });
});

export const genererCharges = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const result = await financesService.genererCharges(scope.idResidence, req.body.periode, scope.idBatiment);
  await audit(req, {
    action: "charges.generer",
    targetType: "Charge",
    idResidence: scope.idResidence,
    summary: `Appel de charges ${result.libelle} : ${result.generated} créé(s), ${result.dejaExistants} déjà existant(s)`,
    details: { ...result, idBatiment: scope.idBatiment ?? null },
  });
  res.status(200).json({ ok: true, ...result });
});

export const updateDepense = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const depense = await financesService.updateDepense(scope.idResidence, req.params.id as string, req.body);
  await audit(req, {
    action: "depense.update",
    targetType: "Depense",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: `Modification : ${depense.fournisseur} — ${formatMontant(depense.montant as number)}`,
    details: { changes: req.body },
  });
  res.status(200).json({ ok: true, depense });
});

export const deleteDepense = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const { depense } = await financesService.deleteDepense(scope.idResidence, req.params.id as string);
  await audit(req, {
    action: "depense.delete",
    targetType: "Depense",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: `${depense.typeDepense === "facture" ? "Facture" : "Dépense"} supprimée : ${depense.fournisseur} — ${formatMontant(depense.montant)}`,
  });
  res.status(200).json({ ok: true });
});

// Older screens send { montant, statut: "Payée" | "À payer" | "En retard" }; they are mapped here.
export const updateCharge = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const body = req.body as { totalDu?: number; montant?: number; statut?: string; logement?: string; resident?: string; telephone?: string };
  const statut = body.statut === undefined ? undefined : body.statut === "paye" || body.statut === "Payée" ? "paye" : "impaye";
  const charge = await financesService.updateCharge(
    scope.idResidence,
    req.params.id as string,
    { totalDu: body.totalDu ?? body.montant, statut, logement: body.logement, resident: body.resident, telephone: body.telephone, encaissePar: scope.actorName },
    scope.idBatiment,
  );
  await audit(req, {
    action: "charge.update",
    targetType: "Charge",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: `Charge modifiée : ${charge.logement} — ${formatMontant(charge.totalDu as number)} (${charge.statut === "paye" ? "payée" : "à payer"})`,
    details: { changes: req.body },
  });
  res.status(200).json({ ok: true, charge });
});

export const deleteCharge = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const { charge, detteRetablie } = await financesService.deleteCharge(
    scope.idResidence,
    req.params.id as string,
    scope.idBatiment,
    typeof req.query.statut === "string" ? req.query.statut : undefined,
  );
  await audit(req, {
    action: "charge.delete",
    targetType: "Charge",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: detteRetablie
      ? `Paiement annulé, somme de nouveau due : ${charge.logement} — ${formatMontant(charge.totalDu as number)}`
      : `Charge supprimée : ${charge.logement} — ${formatMontant(charge.totalDu as number)} (${charge.statut === "paye" ? "payée" : "à payer"})`,
  });
  res.status(200).json({ ok: true });
});
