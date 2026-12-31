import { Schema, model } from "mongoose";

// See services/revocation.service.ts. Rows remove themselves once the old keys have expired.
export interface IAccesRevoque {
  _id: string;
  le: Date;
  expireLe: Date;
}

const accesRevoqueSchema = new Schema<IAccesRevoque>({
  _id: { type: String, required: true },
  le: { type: Date, required: true },
  expireLe: { type: Date, required: true, expires: 0 },
});

export const AccesRevoque = model<IAccesRevoque>("AccesRevoque", accesRevoqueSchema, "acces_revoques");
