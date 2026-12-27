import { Batiment } from "../models/Batiment";
import { Residence } from "../models/Residence";
import { audit } from "../services/audit.service";
import { loadActiveAdmin } from "../services/auth.service";
import * as residenceService from "../services/residence.service";
import { AppError, asyncHandler } from "../utils/AppError";
import { idOf } from "../utils/format";

export const list = asyncHandler(async (req, res) => {
  res.status(200).json({ ok: true, residences: await residenceService.listResidences() });
});

export const details = asyncHandler(async (req, res) => {
  const roles = req.user?.roles ?? [];
  if (!roles.includes("super_admin")) {
    const admin = await loadActiveAdmin(req.user!.sub);
    if (!admin.idResidence || String(admin.idResidence) !== req.params.id) {
      throw new AppError(403, "Accès interdit à cette résidence");
    }
  }
  res.status(200).json({ ok: true, ...(await residenceService.getResidenceDetails(req.params.id as string)) });
});

export const create = asyncHandler(async (req, res) => {
  const residence = await residenceService.createResidence(
    req.body as { nom: string; localisation: string; maxBatiments?: number },
  );
  await audit(req, { action: "residence.create", targetType: "Residence", targetId: idOf(residence), idResidence: idOf(residence), summary: `Résidence créée : ${residence.nom}` });
  res.status(201).json({ ok: true, residence });
});

export const createBatiment = asyncHandler(async (req, res) => {
  const roles = req.user?.roles ?? [];
  const isSuperAdmin = roles.includes("super_admin");
  if (!isSuperAdmin) {
    const admin = await loadActiveAdmin(req.user!.sub);
    if (admin.role !== "admin" || !admin.idResidence || String(admin.idResidence) !== req.params.id) {
      throw new AppError(403, "Vous ne pouvez ajouter des bâtiments que dans votre résidence");
    }
  }
  const batiment = await residenceService.createBatiment(
    req.params.id as string,
    req.body as { nom: string; etages: number; maxAppartements?: number },
    isSuperAdmin,
  );
  await audit(req, { action: "batiment.create", targetType: "Batiment", targetId: idOf(batiment), idResidence: req.params.id as string, summary: `Bâtiment créé : ${batiment.nom}` });
  res.status(201).json({ ok: true, batiment });
});

export const update = asyncHandler(async (req, res) => {
  const roles = req.user?.roles ?? [];
  const isSuperAdmin = roles.includes("super_admin");
  if (!isSuperAdmin) {
    const admin = await loadActiveAdmin(req.user!.sub);
    if (admin.role !== "admin" || !admin.idResidence || String(admin.idResidence) !== req.params.id) {
      throw new AppError(403, "Vous ne pouvez modifier que votre résidence");
    }
  }
  const residence = await residenceService.updateResidence(
    req.params.id as string,
    req.body as { nom?: string; localisation?: string; maxBatiments?: number },
    isSuperAdmin,
  );
  await audit(req, { action: "residence.update", targetType: "Residence", targetId: req.params.id as string, idResidence: req.params.id as string, summary: `Résidence modifiée : ${residence.nom}`, details: { changes: req.body } });
  res.status(200).json({ ok: true, residence });
});

export const remove = asyncHandler(async (req, res) => {
  const residence = await Residence.findById(req.params.id);
  await residenceService.deleteResidence(req.params.id as string);
  await audit(req, { action: "residence.delete", targetType: "Residence", targetId: req.params.id as string, summary: `Résidence supprimée avec toutes ses données : ${residence?.nom ?? req.params.id}` });
  res.status(200).json({ ok: true });
});

export const updateBatiment = asyncHandler(async (req, res) => {
  const roles = req.user?.roles ?? [];
  if (!roles.includes("super_admin")) {
    const admin = await loadActiveAdmin(req.user!.sub);
    if (admin.role !== "admin" || !admin.idResidence || String(admin.idResidence) !== req.params.id) {
      throw new AppError(403, "Vous ne pouvez modifier des bâtiments que dans votre résidence");
    }
  }
  const batiment = await residenceService.updateBatiment(
    req.params.id as string,
    req.params.batimentId as string,
    req.body as { nom?: string; etages?: number; maxAppartements?: number },
  );
  await audit(req, { action: "batiment.update", targetType: "Batiment", targetId: req.params.batimentId as string, idResidence: req.params.id as string, summary: `Bâtiment modifié : ${batiment.nom}`, details: { changes: req.body } });
  res.status(200).json({ ok: true, batiment });
});

export const removeBatiment = asyncHandler(async (req, res) => {
  const roles = req.user?.roles ?? [];
  if (!roles.includes("super_admin")) {
    const admin = await loadActiveAdmin(req.user!.sub);
    if (admin.role !== "admin" || !admin.idResidence || String(admin.idResidence) !== req.params.id) {
      throw new AppError(403, "Vous ne pouvez supprimer des bâtiments que dans votre résidence");
    }
  }
  const batiment = await Batiment.findOne({ _id: req.params.batimentId, idResidence: req.params.id });
  await residenceService.deleteBatiment(req.params.id as string, req.params.batimentId as string);
  await audit(req, { action: "batiment.delete", targetType: "Batiment", targetId: req.params.batimentId as string, idResidence: req.params.id as string, summary: `Bâtiment supprimé avec ses appartements et résidents : ${batiment?.nom ?? req.params.batimentId}` });
  res.status(200).json({ ok: true });
});
