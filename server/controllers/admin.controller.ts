import { Admin } from "../models/Admin";
import { createAdminAccount, deleteAdminAccount, reassignAdmin, resetAdminPassword, updateAdminAccount, type CreateAdminInput } from "../services/admin.service";
import { audit } from "../services/audit.service";
import { asyncHandler } from "../utils/AppError";
import { idOf } from "../utils/format";

const roleLabel = (role: string) => (role === "sub_admin" ? "sous-admin" : "admin");

export const create = asyncHandler(async (req, res) => {
  const admin = await createAdminAccount(req.body as CreateAdminInput, req.user);
  await audit(req, {
    action: "admin.create",
    targetType: "Admin",
    targetId: idOf(admin),
    idResidence: admin.idResidence ? String(admin.idResidence) : null,
    summary: `Compte ${roleLabel(String(admin.role))} créé : ${admin.prenom} ${admin.nom} (${admin.email})`,
  });
  res.status(201).json({ ok: true, admin });
});

export const update = asyncHandler(async (req, res) => {
  const admin = await updateAdminAccount(req.params.id as string, req.body, req.user);
  await audit(req, {
    action: "admin.update",
    targetType: "Admin",
    targetId: req.params.id as string,
    idResidence: admin.idResidence ? String(admin.idResidence) : null,
    summary: `Compte modifié : ${admin.prenom} ${admin.nom}${req.body.password ? " (mot de passe réinitialisé)" : ""}`,
    details: { champs: Object.keys(req.body).filter((k) => k !== "password") },
  });
  res.status(200).json({ ok: true, admin });
});

export const remove = asyncHandler(async (req, res) => {
  const target = await Admin.findById(req.params.id);
  await deleteAdminAccount(req.params.id as string, req.user);
  await audit(req, {
    action: "admin.delete",
    targetType: "Admin",
    targetId: req.params.id as string,
    idResidence: target?.idResidence ? String(target.idResidence) : null,
    summary: `Compte ${roleLabel(target?.role ?? "")} supprimé : ${target ? `${target.prenom} ${target.nom} (${target.email})` : req.params.id}`,
  });
  res.status(200).json({ ok: true });
});

export const reassign = asyncHandler(async (req, res) => {
  const { admin, residence } = await reassignAdmin(req.params.id as string, req.body.idResidence as string);
  await audit(req, {
    action: "admin.reassign",
    targetType: "Admin",
    targetId: req.params.id as string,
    idResidence: residence.id,
    summary: `Admin attribué à la résidence ${residence.nom} : ${admin.prenom} ${admin.nom}`,
  });
  res.status(200).json({ ok: true, admin });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await resetAdminPassword(req.params.id as string, req.user!);
  const target = await Admin.findById(req.params.id);
  await audit(req, {
    action: "admin.reset_password",
    targetType: "Admin",
    targetId: req.params.id as string,
    idResidence: target?.idResidence ? String(target.idResidence) : null,
    summary: `Mot de passe réinitialisé : ${target ? `${target.prenom} ${target.nom}` : req.params.id}`,
  });
  res.status(200).json({ ok: true, ...result });
});
