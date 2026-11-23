import { Schema, model, type Types } from "mongoose";
import { publicJson } from "./fields";

// Who did what, for money and account actions. Append-only.
export interface IAuditLog {
  idResidence?: Types.ObjectId | null;
  actorId: string;
  actorRole: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  details?: Record<string, unknown>;
  ip?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    idResidence: { type: Schema.Types.ObjectId, ref: "Residence", default: null, index: true },
    actorId: { type: String, required: true },
    actorRole: { type: String, required: true },
    actorName: { type: String, required: true },
    action: { type: String, required: true, index: true },
    targetType: { type: String, required: true },
    targetId: { type: String },
    summary: { type: String, required: true, maxlength: 500 },
    details: { type: Schema.Types.Mixed },
    ip: { type: String, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: publicJson },
);

auditLogSchema.index({ idResidence: 1, createdAt: -1 });
// Kept two years, then removed automatically.
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 365 * 24 * 60 * 60 });

export const AuditLog = model<IAuditLog>("AuditLog", auditLogSchema, "audit_logs");
