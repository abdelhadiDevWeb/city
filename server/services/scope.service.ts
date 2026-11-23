import type { Request } from "express";
import mongoose from "mongoose";
import { Residence } from "../models/Residence";
import { AppError } from "../utils/AppError";
import { loadActiveAdmin } from "./auth.service";
import { trustedFilter } from "../utils/mongo";

export type StaffRole = "super_admin" | "admin" | "sub_admin";

// Where a staff request is allowed to act.
//  - super_admin: the residence named in `?idResidence=` (never guessed)
//  - admin:       their residence
//  - sub_admin:   their residence, narrowed to their building where the module supports it
export type StaffScope = {
  role: StaffRole;
  idResidence: string;
  idBatiment?: string;
  actorId: string;
  actorName: string;
};

export async function staffScope(req: Request): Promise<StaffScope> {
  const roles = req.user?.roles ?? [];
  if (roles.includes("super_admin")) {
    const raw = req.query.idResidence ?? (req.body as { idResidence?: unknown } | undefined)?.idResidence;
    if (raw === undefined || raw === "") throw new AppError(400, "Précisez la résidence (idResidence)");
    if (typeof raw !== "string" || !mongoose.Types.ObjectId.isValid(raw)) throw new AppError(400, "idResidence invalide");
    if (!(await Residence.exists({ _id: raw }))) throw new AppError(404, "Résidence introuvable");
    return { role: "super_admin", idResidence: raw, actorId: req.user!.sub, actorName: "Super Admin" };
  }

  const admin = await loadActiveAdmin(req.user!.sub);
  if (!admin.idResidence) throw new AppError(403, "Aucune résidence attribuée");
  const isSub = admin.role === "sub_admin";
  if (isSub && !admin.idBatiment) throw new AppError(403, "Aucun bâtiment attribué");
  return {
    role: admin.role,
    idResidence: String(admin.idResidence),
    idBatiment: isSub ? String(admin.idBatiment) : undefined,
    actorId: String(admin._id),
    actorName: `${admin.prenom} ${admin.nom} (${isSub ? "Sous-Admin" : "Admin"})`,
  };
}

// Residence-level settings and records (documents, configuration, staff, expenses) are
// managed by the residence's admin; a sub-admin can read them but not change them.
export function assertResidenceWriter(scope: StaffScope): void {
  if (scope.role === "sub_admin") {
    throw new AppError(403, "Lecture seule : seul l'admin de la résidence peut modifier ces informations.");
  }
}

// For records that may belong to one building: a sub-admin may only touch their building's.
// Residence-wide records (no building) stay with the admin.
export function assertCanEditRecord(scope: StaffScope, recordBatiment: unknown): void {
  if (scope.role !== "sub_admin") return;
  if (!recordBatiment || String(recordBatiment) !== scope.idBatiment) {
    throw new AppError(403, "Cet élément ne concerne pas votre bâtiment.");
  }
}

// Read filter: a sub-admin sees residence-wide records plus their own building's.
export function visibleToScope(scope: StaffScope): Record<string, unknown> {
  const filter: Record<string, unknown> = { idResidence: new mongoose.Types.ObjectId(scope.idResidence) };
  if (scope.role === "sub_admin") {
    filter.$or = [{ idBatiment: null }, { idBatiment: new mongoose.Types.ObjectId(scope.idBatiment) }];
  }
  return trustedFilter(filter) as Record<string, unknown>;
}
