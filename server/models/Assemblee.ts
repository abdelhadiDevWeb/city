import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { publicJson } from "./fields";

export const MAJORITES = ["Art. 24 (Majorité simple)", "Art. 25 (Majorité absolue)", "Art. 26 (Double majorité)"] as const;
export type Majorite = (typeof MAJORITES)[number];
export type Choix = "pour" | "contre" | "abstention";

export interface IVote {
  choix: Choix;
  // Voting weight of the flat (tantièmes / quote-parts).
  tantiemes: number;
  idAppartement?: Types.ObjectId | null;
  createdAt: Date;
}

export interface IResolution {
  _id: Types.ObjectId;
  numero: number;
  titre: string;
  description: string;
  majoriteRequise: Majorite;
  votes: IVote[];
  // Set when the chair closes the vote; until then it is computed live.
  cloturee: boolean;
}

// General assembly of a residence's co-owners, with its resolutions and recorded votes.
export interface IAssemblee {
  idResidence: Types.ObjectId;
  titre: string;
  type: "AGO" | "AGE";
  date: string;
  heure: string;
  lieu: string;
  quorumTantiemes: number;
  quorumTotal: number;
  presidentsSeance: string;
  scrutateurs: string;
  secretaire: string;
  statut: "Convoquée" | "En cours" | "Clôturée";
  ordreDuJour: string[];
  resolutions: IResolution[];
  createdAt: Date;
  updatedAt: Date;
}

export type AssembleeDocument = HydratedDocument<IAssemblee>;

const voteSchema = new Schema<IVote>(
  {
    choix: { type: String, enum: ["pour", "contre", "abstention"], required: true },
    tantiemes: { type: Number, required: true, min: 1, max: 100000 },
    idAppartement: { type: Schema.Types.ObjectId, ref: "Appartement", default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const resolutionSchema = new Schema<IResolution>({
  numero: { type: Number, required: true },
  titre: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: "", trim: true, maxlength: 3000 },
  majoriteRequise: { type: String, enum: MAJORITES, required: true },
  votes: { type: [voteSchema], default: [] },
  cloturee: { type: Boolean, default: false },
});

const assembleeSchema = new Schema<IAssemblee>(
  {
    idResidence: { type: Schema.Types.ObjectId, ref: "Residence", required: true },
    titre: { type: String, required: true, trim: true, maxlength: 200 },
    type: { type: String, enum: ["AGO", "AGE"], required: true },
    date: { type: String, required: true },
    heure: { type: String, default: "18:00" },
    lieu: { type: String, default: "", trim: true, maxlength: 200 },
    quorumTantiemes: { type: Number, default: 0, min: 0 },
    quorumTotal: { type: Number, default: 1000, min: 1 },
    presidentsSeance: { type: String, default: "À désigner en début de séance", trim: true },
    scrutateurs: { type: String, default: "À élire en séance", trim: true },
    secretaire: { type: String, default: "Syndic de copropriété", trim: true },
    statut: { type: String, enum: ["Convoquée", "En cours", "Clôturée"], default: "Convoquée" },
    ordreDuJour: { type: [String], default: [] },
    resolutions: { type: [resolutionSchema], default: [] },
  },
  { timestamps: true, toJSON: publicJson },
);

assembleeSchema.index({ idResidence: 1, date: -1 });

export const Assemblee = model<IAssemblee>("Assemblee", assembleeSchema);
