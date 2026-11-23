import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { publicJson } from "./fields";

export interface IPostComment {
  _id: Types.ObjectId;
  idAuthor: Types.ObjectId;
  text: string;
  createdAt: Date;
}

// Resident community feed of a residence.
export interface IPost {
  idResidence: Types.ObjectId;
  idAuthor: Types.ObjectId;
  text: string;
  imageUrl?: string;
  event?: { titre: string; date: string; lieu: string; imageUrl?: string } | null;
  likes: Types.ObjectId[];
  comments: IPostComment[];
  createdAt: Date;
  updatedAt: Date;
}

export type PostDocument = HydratedDocument<IPost>;

const postSchema = new Schema<IPost>(
  {
    idResidence: { type: Schema.Types.ObjectId, ref: "Residence", required: true },
    idAuthor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    text: { type: String, required: true, trim: true, maxlength: 3000 },
    imageUrl: { type: String, trim: true, maxlength: 2048 },
    event: {
      type: new Schema({ titre: String, date: String, lieu: String, imageUrl: String }, { _id: false }),
      default: null,
    },
    likes: { type: [Schema.Types.ObjectId], default: [] },
    comments: {
      type: [
        new Schema(
          {
            idAuthor: { type: Schema.Types.ObjectId, ref: "User", required: true },
            text: { type: String, required: true, trim: true, maxlength: 1000 },
            createdAt: { type: Date, default: Date.now },
          },
          { _id: true },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true, toJSON: publicJson },
);

postSchema.index({ idResidence: 1, createdAt: -1 });

export const Post = model<IPost>("Post", postSchema);
