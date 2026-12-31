import crypto from "node:crypto";
import { Readable } from "node:stream";
import mongoose from "mongoose";
import { AppError } from "../utils/AppError";

// Photos attached to residents' posts, stored in GridFS (bucket "post_images").
// Served from an unguessable link (/api/posts/images/<id>/<key>) so that <img> tags and the
// mobile image component can load them without sending a token.

const MAX_IMAGES_PAR_JOUR = 20;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const MAGIC: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
};

export const IMAGE_PATH = /^\/api\/posts\/images\/([a-f0-9]{24})\/([A-Za-z0-9_-]{32})$/;

function bucket() {
  const db = mongoose.connection.db;
  if (!db) throw new AppError(503, "Base de données indisponible");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: "post_images" });
}

// The real type is read from the file's first bytes, whatever the client claims.
function detectType(buffer: Buffer): string | null {
  for (const [type, matches] of Object.entries(MAGIC)) if (buffer.length > 12 && matches(buffer)) return type;
  return null;
}

export async function storeImage(owner: { userId: string; idResidence: string }, buffer: Buffer): Promise<string> {
  if (buffer.length === 0) throw new AppError(400, "Image vide");
  if (buffer.length > MAX_IMAGE_BYTES) throw new AppError(413, "Image trop volumineuse (5 Mo max)");
  const type = detectType(buffer);
  if (!type) throw new AppError(415, "Format non accepté : JPEG, PNG ou WEBP uniquement");

  // Photos can be sent without being used in a post: a daily limit keeps one person from filling the storage.
  const envoyees = await bucket()
    .find({ "metadata.idUser": owner.userId, uploadDate: { $gte: new Date(Date.now() - 86_400_000) } })
    .limit(MAX_IMAGES_PAR_JOUR)
    .toArray();
  if (envoyees.length >= MAX_IMAGES_PAR_JOUR) throw new AppError(429, `Limite atteinte : ${MAX_IMAGES_PAR_JOUR} photos par jour. Réessayez demain.`);

  const key = crypto.randomBytes(24).toString("base64url");
  const upload = bucket().openUploadStream(`post-${Date.now()}`, {
    metadata: { idResidence: owner.idResidence, idUser: owner.userId, key, contentType: type },
  });
  await new Promise<void>((resolve, reject) => {
    Readable.from(buffer).pipe(upload).on("finish", () => resolve()).on("error", reject);
  });
  return `/api/posts/images/${String(upload.id)}/${key}`;
}

type ImageFile = { _id: mongoose.Types.ObjectId; length: number; metadata?: { idResidence?: string; idUser?: string; key?: string; contentType?: string } };

async function findFile(id: string): Promise<ImageFile | null> {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const [file] = await bucket().find({ _id: new mongoose.Types.ObjectId(id) }).toArray();
  return (file as unknown as ImageFile) ?? null;
}

export async function openImage(id: string, key: string) {
  const file = await findFile(id);
  // Same answer for "no such image" and "wrong key": the link either works or it doesn't.
  const expected = file?.metadata?.key;
  if (!file || !expected || expected.length !== key.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(key))) {
    throw new AppError(404, "Image introuvable");
  }
  return { stream: bucket().openDownloadStream(file._id), type: file.metadata?.contentType ?? "application/octet-stream", length: file.length };
}

// A post may only reference a photo its author uploaded, in the same residence.
export async function assertImageOwnedBy(path: string, owner: { userId: string; idResidence: string }): Promise<void> {
  const match = IMAGE_PATH.exec(path);
  if (!match) throw new AppError(400, "Lien d'image invalide");
  const file = await findFile(match[1]!);
  if (!file || file.metadata?.key !== match[2] || file.metadata?.idUser !== owner.userId || file.metadata?.idResidence !== owner.idResidence) {
    throw new AppError(403, "Cette image ne vous appartient pas");
  }
}

// Every photo uploaded by these residents, or in this residence, when they are deleted.
export async function deleteImagesOf(owner: { idResidence: string } | { userIds: string[] }): Promise<void> {
  const filter = "userIds" in owner ? { "metadata.idUser": { $in: owner.userIds } } : { "metadata.idResidence": owner.idResidence };
  for (const file of await bucket().find(filter).toArray()) await bucket().delete(file._id);
}

export async function deleteImage(path: string | undefined | null): Promise<void> {
  const match = path ? IMAGE_PATH.exec(path) : null;
  if (!match) return;
  try {
    await bucket().delete(new mongoose.Types.ObjectId(match[1]!));
  } catch {
    // Already gone.
  }
}
