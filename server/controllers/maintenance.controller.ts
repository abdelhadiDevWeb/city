import type { Request } from "express";
import { audit } from "../services/audit.service";
import * as maintenanceService from "../services/maintenance.service";
import { staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";
import { formatMontant, idOf } from "../utils/format";

// A repair cost becomes an expense of the residence: like any expense, it is written in the log.
async function auditFrais(req: Request, idResidence: string, incident: unknown, frais: maintenanceService.FraisReparation | null) {
  if (!frais) return;
  await audit(req, {
    action: "depense.reparation",
    targetType: "Incident",
    targetId: idOf(incident),
    idResidence,
    summary: `Dépense ${formatMontant(frais.montant)} — ${frais.fournisseur}`,
  });
}

export const getMaintenance = asyncHandler(async (req, res) => {
  const data = await maintenanceService.getMaintenance(await staffScope(req));
  res.status(200).json({ ok: true, ...data });
});

export const createIncident = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const { incident, frais } = await maintenanceService.createIncident(scope, req.body);
  await auditFrais(req, scope.idResidence, incident, frais);
  res.status(201).json({ ok: true, incident });
});

export const updateStatut = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const { incident, frais } = await maintenanceService.updateIncidentStatut(scope, req.params.id as string, req.body.statut);
  await auditFrais(req, scope.idResidence, incident, frais);
  res.status(200).json({ ok: true, incident });
});

export const updateIncident = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const { incident, frais } = await maintenanceService.updateIncident(scope, req.params.id as string, req.body);
  await auditFrais(req, scope.idResidence, incident, frais);
  res.status(200).json({ ok: true, incident });
});

export const deleteIncident = asyncHandler(async (req, res) => {
  await maintenanceService.deleteIncident(await staffScope(req), req.params.id as string);
  res.status(200).json({ ok: true });
});
