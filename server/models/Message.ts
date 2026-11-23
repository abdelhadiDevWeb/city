import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { publicJson } from "./fields";

export const MESSAGE_CHANNELS = ["residence", "batiment", "direct"] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

export interface IMessage {
  idResidence: Types.ObjectId;
  channel: MessageChannel;
  // Set for building messages.
  idBatiment?: Types.ObjectId | null;
  idAuthor: Types.ObjectId;
  // Direct messages only.
  idRecipient?: Types.ObjectId | null;
  text: string;
  createdAt: Date;
  updatedAt: Date;
}

export type MessageDocument = HydratedDocument<IMessage>;

const messageSchema = new Schema<IMessage>(
  {
    idResidence: { type: Schema.Types.ObjectId, ref: "Residence", required: true },
    channel: { type: String, enum: MESSAGE_CHANNELS, required: true },
    idBatiment: { type: Schema.Types.ObjectId, ref: "Batiment", default: null },
    idAuthor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idRecipient: { type: Schema.Types.ObjectId, ref: "User", default: null },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true, toJSON: publicJson },
);

messageSchema.index({ idResidence: 1, channel: 1, idBatiment: 1, createdAt: -1 });
messageSchema.index({ idAuthor: 1, idRecipient: 1, createdAt: -1 });

export const Message = model<IMessage>("Message", messageSchema);
