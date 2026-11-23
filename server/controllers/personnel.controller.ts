import type { Request } from "express";
import * as personnelService from "../services/personnel.service";
import { assertResidenceWriter, staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";

// Staff and tasks belong to the residence: its admin manages them; a sub-admin reads them and
// can move a task's status forward (they supervise the work in their building).

const isSuperAdmin = (req: Request) => (req.user?.roles ?? []).includes("super_admin");

export const getPersonnel = asyncHandler(async (req, res) => {
  // Platform overview: a Super Admin reading without a residence sees every residence's staff.
  if (isSuperAdmin(req) && !req.query.idResidence) {
    return res.status(200).json({ ok: true, ...(await personnelService.getAllPersonnel()) });
  }
  const scope = await staffScope(req);
  res.status(200).json({ ok: true, ...(await personnelService.getPersonnel(scope.idResidence)) });
});

async function writerScope(req: Request) {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  return scope;
}

export const createTache = asyncHandler(async (req, res) => {
  const scope = await writerScope(req);
  res.status(201).json({ ok: true, tache: await personnelService.createTache(scope.idResidence, req.body) });
});

export const updateTacheStatut = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const tache = await personnelService.updateTacheStatut(scope.idResidence, req.params.id as string, req.body.statut);
  res.status(200).json({ ok: true, tache });
});

export const createPersonnel = asyncHandler(async (req, res) => {
  const scope = await writerScope(req);
  res.status(201).json({ ok: true, staff: await personnelService.createPersonnel(scope.idResidence, req.body) });
});

export const updatePersonnel = asyncHandler(async (req, res) => {
  const scope = await writerScope(req);
  res.status(200).json({ ok: true, staff: await personnelService.updatePersonnel(scope.idResidence, req.params.id as string, req.body) });
});

export const deletePersonnel = asyncHandler(async (req, res) => {
  const scope = await writerScope(req);
  await personnelService.deletePersonnel(scope.idResidence, req.params.id as string);
  res.status(200).json({ ok: true });
});

export const updateTache = asyncHandler(async (req, res) => {
  const scope = await writerScope(req);
  res.status(200).json({ ok: true, tache: await personnelService.updateTache(scope.idResidence, req.params.id as string, req.body) });
});

export const deleteTache = asyncHandler(async (req, res) => {
  const scope = await writerScope(req);
  await personnelService.deleteTache(scope.idResidence, req.params.id as string);
  res.status(200).json({ ok: true });
});
