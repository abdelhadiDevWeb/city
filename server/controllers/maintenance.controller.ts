import * as maintenanceService from "../services/maintenance.service";
import { staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";

export const getMaintenance = asyncHandler(async (req, res) => {
  const data = await maintenanceService.getMaintenance(await staffScope(req));
  res.status(200).json({ ok: true, ...data });
});

export const createIncident = asyncHandler(async (req, res) => {
  const incident = await maintenanceService.createIncident(await staffScope(req), req.body);
  res.status(201).json({ ok: true, incident });
});

export const updateStatut = asyncHandler(async (req, res) => {
  const incident = await maintenanceService.updateIncidentStatut(await staffScope(req), req.params.id as string, req.body.statut);
  res.status(200).json({ ok: true, incident });
});

export const updateIncident = asyncHandler(async (req, res) => {
  const incident = await maintenanceService.updateIncident(await staffScope(req), req.params.id as string, req.body);
  res.status(200).json({ ok: true, incident });
});

export const deleteIncident = asyncHandler(async (req, res) => {
  await maintenanceService.deleteIncident(await staffScope(req), req.params.id as string);
  res.status(200).json({ ok: true });
});
