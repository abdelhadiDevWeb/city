import { Schema, model, type HydratedDocument } from "mongoose";
import { authFields, emailField, publicJson, type AuthFields } from "./fields";

export interface ISuperAdmin extends AuthFields {
  nomComplet: string;
  email: string;
  // Second step at sign-in: a code from a phone app. The secret waits here until a first code proves the phone works.
  deuxEtapesActif?: boolean;
  deuxEtapesSecret?: string;
  deuxEtapesDernierPas?: number;
  // Backup codes, scrambled; each one works once.
  deuxEtapesSecours?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type SuperAdminDocument = HydratedDocument<ISuperAdmin>;

const superAdminSchema = new Schema<ISuperAdmin>(
  {
    nomComplet: { type: String, required: true, trim: true, maxlength: 120 },
    email: emailField,
    deuxEtapesActif: { type: Boolean, default: false },
    deuxEtapesSecret: { type: String, select: false },
    deuxEtapesDernierPas: { type: Number, default: 0, select: false },
    deuxEtapesSecours: { type: [String], default: undefined, select: false },
    ...authFields,
  },
  { timestamps: true, toJSON: publicJson },
);

export const SuperAdmin = model<ISuperAdmin>("SuperAdmin", superAdminSchema);
