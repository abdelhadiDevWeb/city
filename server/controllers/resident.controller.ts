import type { Request } from "express";
import { User } from "../models/User";
import { audit } from "../services/audit.service";
import { loadActiveAdmin } from "../services/auth.service";
import * as residentService from "../services/resident.service";
import { asyncHandler } from "../utils/AppError";

async function getActor(req: Request): Promise<residentService.ActorInfo> {
  const roles = req.user?.roles ?? [];
  if (roles.includes("super_admin")) {
    return req.user!;
  }
  return await loadActiveAdmin(req.user!.sub);
}

export const list = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const residenceFilter = req.query.idResidence as string | undefined;
  res.status(200).json({ ok: true, residents: await residentService.listResidents(actor, residenceFilter) });
});

export const create = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const resident = await residentService.createResident(actor, req.body as residentService.NewResident);
  await audit(req, {
    action: "resident.create",
    targetType: "User",
    targetId: resident.id,
    idResidence: resident.idResidence ? String(resident.idResidence) : null,
    summary: `Résident créé : ${resident.prenom} ${resident.nom} — ${resident.batiment?.nom ?? ""} appt ${resident.appartement?.nom ?? ""}`,
  });
  res.status(201).json({ ok: true, resident });
});

export const update = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const resident = await residentService.updateResident(req.params.id as string, actor, req.body);
  await audit(req, {
    action: "resident.update",
    targetType: "User",
    targetId: req.params.id as string,
    idResidence: resident.idResidence ? String(resident.idResidence) : null,
    summary: `Résident modifié : ${resident.prenom} ${resident.nom}`,
    details: { champs: Object.keys(req.body) },
  });
  res.status(200).json({ ok: true, resident });
});

export const remove = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const target = await User.findById(req.params.id);
  await residentService.deleteResident(req.params.id as string, actor);
  await audit(req, {
    action: "resident.delete",
    targetType: "User",
    targetId: req.params.id as string,
    idResidence: target?.idResidence ? String(target.idResidence) : null,
    summary: `Résident supprimé : ${target ? `${target.prenom} ${target.nom} (${target.email})` : req.params.id}`,
  });
  res.status(200).json({ ok: true });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const result = await residentService.resetResidentPassword(req.params.id as string, actor);
  const target = await User.findById(req.params.id);
  await audit(req, {
    action: "resident.reset_password",
    targetType: "User",
    targetId: req.params.id as string,
    idResidence: target?.idResidence ? String(target.idResidence) : null,
    summary: `Mot de passe réinitialisé : ${target ? `${target.prenom} ${target.nom}` : req.params.id}`,
  });
  res.status(200).json({ ok: true, ...result });
});
