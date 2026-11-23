import type { Request } from "express";
import mongoose from "mongoose";
import { httpLogger } from "../middleware/logger";
import { Admin } from "../models/Admin";
import { AuditLog } from "../models/AuditLog";
import { SuperAdmin } from "../models/SuperAdmin";
import { trustedFilter } from "../utils/mongo";

const log = httpLogger.logger;

export type AuditEntry = {
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  idResidence?: string | null;
  details?: Record<string, unknown>;
};

async function actorOf(req: Request): Promise<{ id: string; role: string; name: string }> {
  const id = req.user?.sub ?? "unknown";
  const role = req.user?.roles[0] ?? "unknown";
  if (role === "super_admin") {
    const sa = await SuperAdmin.findById(id);
    return { id, role, name: sa?.nomComplet ?? "Super Admin" };
  }
  const admin = await Admin.findById(id);
  return { id, role, name: admin ? `${admin.prenom} ${admin.nom}` : role };
}

// Never blocks or fails the action it records: an audit write error is only logged.
export async function audit(req: Request, entry: AuditEntry): Promise<void> {
  try {
    const actor = await actorOf(req);
    await AuditLog.create({
      idResidence: entry.idResidence && mongoose.Types.ObjectId.isValid(entry.idResidence) ? entry.idResidence : null,
      actorId: actor.id,
      actorRole: actor.role,
      actorName: actor.name,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      summary: entry.summary.slice(0, 500),
      details: entry.details,
      ip: req.ip?.slice(0, 64),
    });
  } catch (err) {
    log.error({ err, action: entry.action }, "audit log write failed");
  }
}

export async function listAudit(filter: { idResidence?: string; before?: Date; limit?: number }) {
  const query: Record<string, unknown> = {};
  if (filter.idResidence) query.idResidence = new mongoose.Types.ObjectId(filter.idResidence);
  if (filter.before) query.createdAt = { $lt: filter.before };
  const rows = await AuditLog.find(trustedFilter(query)).sort({ createdAt: -1 }).limit(Math.min(filter.limit ?? 100, 500));
  return rows.map((r) => r.toJSON());
}
