import { Schema, model, type Document, type Types } from "mongoose";
import { publicJson } from "./fields";

// One line of a monthly call for funds, copied from the residence's charge types at generation time.
export interface ChargeLigne {
  nom: string;
  montant: number;
}

export interface ChargeDocument extends Document {
  idResidence: Types.ObjectId;
  idBatiment?: Types.ObjectId;
  idAppartement?: Types.ObjectId;
  // Owner at the time of the charge. Kept when the resident leaves, so history stays intact.
  idUser?: Types.ObjectId | null;
  // Calendar month the charge is for ("2026-11"). Empty for one-off manual payments.
  periode?: string;
  lignes: ChargeLigne[];
  logement: string;
  resident: string;
  telephone: string;
  moisImpayes: number;
  totalDu: number;
  dernierReglement: string;
  statut: "impaye" | "paye";
  modePaiement?: string;
  reference?: string;
  datePaiement?: Date;
  encaissePar?: string;
  // On a debt: what was already paid towards it. `totalDu` is what remains.
  dejaPaye?: number;
  // On a part payment: the debt it was paid towards, and that debt's month.
  idChargeSource?: Types.ObjectId;
  acomptePeriode?: string;
  // When the automatic reminder for this debt went out.
  rappelLe?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const chargeSchema = new Schema<ChargeDocument>(
  {
    idResidence: { type: Schema.Types.ObjectId, ref: "Residence", required: true, index: true },
    idBatiment: { type: Schema.Types.ObjectId, ref: "Batiment" },
    idAppartement: { type: Schema.Types.ObjectId, ref: "Appartement" },
    idUser: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    periode: { type: String, trim: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    lignes: { type: [{ _id: false, nom: { type: String, required: true }, montant: { type: Number, required: true, min: 0 } }], default: [] },
    logement: { type: String, required: true, trim: true },
    resident: { type: String, required: true, trim: true },
    telephone: { type: String, default: "", trim: true },
    moisImpayes: { type: Number, default: 0 },
    totalDu: { type: Number, required: true, min: 0 },
    dernierReglement: { type: String, default: "Jamais" },
    statut: { type: String, enum: ["impaye", "paye"], default: "impaye", index: true },
    modePaiement: { type: String, trim: true },
    reference: { type: String, trim: true },
    datePaiement: { type: Date },
    encaissePar: { type: String, trim: true },
    dejaPaye: { type: Number, min: 0 },
    idChargeSource: { type: Schema.Types.ObjectId, ref: "Charge" },
    acomptePeriode: { type: String, trim: true },
    rappelLe: { type: Date },
  },
  {
    timestamps: true,
    toJSON: publicJson,
    toObject: publicJson,
  },
);

// Generating a month twice must not bill a flat twice.
chargeSchema.index(
  { idAppartement: 1, periode: 1 },
  { unique: true, name: "one_charge_per_flat_and_month", partialFilterExpression: { periode: { $type: "string" }, idAppartement: { $type: "objectId" } } },
);
// Finances: the list of payments in order, and the flats billed for one month.
chargeSchema.index({ idResidence: 1, statut: 1, datePaiement: -1, _id: -1 });
chargeSchema.index({ idResidence: 1, periode: 1 });
chargeSchema.index({ idResidence: 1, acomptePeriode: 1 });

export const Charge = model<ChargeDocument>("Charge", chargeSchema);
