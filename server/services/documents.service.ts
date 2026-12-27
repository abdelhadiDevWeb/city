import { Readable } from "node:stream";
import mongoose from "mongoose";
import { DocumentSyndic, type DocumentSyndicDocument } from "../models/DocumentSyndic";
import { AppError } from "../utils/AppError";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// What may be attached. Anything else is refused, whatever its extension says.
export const ALLOWED_MIME: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/webp": "WEBP",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
};

// Files start with these bytes; checked so a renamed executable can't pass as a PDF.
const MAGIC: Record<string, number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/webp": [0x52, 0x49, 0x46, 0x46],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [0x50, 0x4b, 0x03, 0x04],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [0x50, 0x4b, 0x03, 0x04],
};

function bucket() {
  const db = mongoose.connection.db;
  if (!db) throw new AppError(503, "Base de données indisponible");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: "documents" });
}

export function formatTaille(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

// Accepts "2026-12-31" (date inputs) and "31/12/2026" (older entries).
const MONTHS = ["jan", "fev", "mar", "avr", "mai", "juin", "juil", "aou", "sep", "oct", "nov", "dec"];

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return new Date(Date.UTC(+iso[1]!, +iso[2]! - 1, +iso[3]!));
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (fr) return new Date(Date.UTC(+fr[3]!, +fr[2]! - 1, +fr[1]!));
  // "31 Déc 2026" / "31 Décembre 2026": what the contract form used to save.
  const text = /^(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})$/.exec(value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const month = text ? MONTHS.findIndex((m) => text[2]!.startsWith(m)) : -1;
  if (text && month >= 0) return new Date(Date.UTC(+text[3]!, month, +text[1]!));
  return null;
}

const EXPIRING_SOON_DAYS = 60;

// Always derived from the end date, so it can never go stale.
export function contractStatut(fin?: string, now = new Date()): "Actif" | "Expire bientôt" | "Expiré" {
  const end = parseDate(fin);
  if (!end) return "Actif";
  // Whole days left; 0 on the last day, which still counts.
  const days = Math.floor((end.getTime() - now.getTime()) / 86_400_000) + 1;
  if (days < 0) return "Expiré";
  if (days <= EXPIRING_SOON_DAYS) return "Expire bientôt";
  return "Actif";
}

function fileInfo(d: DocumentSyndicDocument) {
  return d.fichierId ? { nom: d.nomFichier ?? d.nom, type: d.mimeType ?? "", taille: d.tailleOctets ?? 0 } : null;
}

export async function getDocuments(idResidence: string) {
  const docs = await DocumentSyndic.find({ idResidence: new mongoose.Types.ObjectId(idResidence) }).sort({ createdAt: -1 });

  const contrats = docs
    .filter((d) => d.typeDoc === "contrat")
    .map((c) => ({
      id: String(c._id),
      objet: c.objet || c.nom,
      prestataire: c.prestataire || "Prestataire",
      debut: c.debut || "—",
      fin: c.fin || "—",
      statut: contractStatut(c.fin),
      montantAnnuel: c.montantAnnuel || 0,
      fichier: fileInfo(c),
    }));

  const documentsResidence = docs
    .filter((d) => d.typeDoc === "document")
    .map((d) => ({
      id: String(d._id),
      nom: d.nom,
      categorie: d.categorie || "Général",
      format: d.format || "—",
      taille: d.taille || "—",
      ajouteLe: d.ajouteLe,
      fichier: fileInfo(d),
    }));

  return { contrats, documentsResidence };
}

function assertDates(debut?: string, fin?: string) {
  const start = parseDate(debut);
  const end = parseDate(fin);
  if (start && end && end < start) throw new AppError(400, "La date de fin doit être après la date de début");
}

export async function createDocument(
  idResidence: string,
  input: {
    typeDoc: "contrat" | "document";
    nom: string;
    objet?: string;
    prestataire?: string;
    debut?: string;
    fin?: string;
    montantAnnuel?: number;
    categorie?: string;
  },
) {
  assertDates(input.debut, input.fin);
  const doc = await DocumentSyndic.create({
    idResidence,
    typeDoc: input.typeDoc,
    nom: input.nom,
    objet: input.objet,
    prestataire: input.prestataire,
    debut: input.debut,
    fin: input.fin,
    montantAnnuel: input.montantAnnuel || 0,
    categorie: input.categorie,
    // Filled in when a file is attached.
    format: "—",
    taille: "—",
    ajouteLe: new Date().toLocaleDateString("fr-FR"),
  });
  return { ...doc.toJSON(), statut: contractStatut(doc.fin) };
}

export async function updateDocument(
  idResidence: string,
  id: string,
  input: Partial<{
    nom: string;
    objet: string;
    prestataire: string;
    debut: string;
    fin: string;
    montantAnnuel: number;
    categorie: string;
  }>,
) {
  const doc = await DocumentSyndic.findOne({ _id: id, idResidence });
  if (!doc) throw new AppError(404, "Document introuvable");
  if (input.nom !== undefined) doc.nom = input.nom;
  if (input.objet !== undefined) doc.objet = input.objet;
  if (input.prestataire !== undefined) doc.prestataire = input.prestataire;
  if (input.debut !== undefined) doc.debut = input.debut;
  if (input.fin !== undefined) doc.fin = input.fin;
  if (input.debut !== undefined || input.fin !== undefined) assertDates(doc.debut, doc.fin);
  if (input.montantAnnuel !== undefined) doc.montantAnnuel = input.montantAnnuel;
  if (input.categorie !== undefined) doc.categorie = input.categorie;
  await doc.save();
  return { ...doc.toJSON(), statut: contractStatut(doc.fin) };
}

async function removeFile(fichierId?: mongoose.Types.ObjectId | null) {
  if (!fichierId) return;
  try {
    await bucket().delete(fichierId);
  } catch {
    // Already gone: nothing to clean.
  }
}

export async function deleteDocument(idResidence: string, id: string) {
  const doc = await DocumentSyndic.findOneAndDelete({ _id: id, idResidence });
  if (!doc) throw new AppError(404, "Document introuvable");
  await removeFile(doc.fichierId);
  return { ok: true, doc };
}

export async function attachFile(idResidence: string, id: string, file: { buffer: Buffer; mimeType: string; nomFichier: string }) {
  const doc = await DocumentSyndic.findOne({ _id: id, idResidence });
  if (!doc) throw new AppError(404, "Document introuvable");

  const format = ALLOWED_MIME[file.mimeType];
  if (!format) throw new AppError(415, "Type de fichier non accepté (PDF, images, Word ou Excel)");
  if (file.buffer.length === 0) throw new AppError(400, "Fichier vide");
  if (file.buffer.length > MAX_FILE_BYTES) throw new AppError(413, "Fichier trop volumineux (10 Mo max)");
  const magic = MAGIC[file.mimeType]!;
  if (!magic.every((byte, i) => file.buffer[i] === byte)) {
    throw new AppError(415, "Le contenu du fichier ne correspond pas à son type");
  }

  const nomFichier = file.nomFichier.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 150) || `document.${format.toLowerCase()}`;
  const upload = bucket().openUploadStream(nomFichier, {
    metadata: { idResidence: String(idResidence), idDocument: String(doc._id), contentType: file.mimeType },
  });
  await new Promise<void>((resolve, reject) => {
    Readable.from(file.buffer).pipe(upload).on("finish", () => resolve()).on("error", reject);
  });

  const previous = doc.fichierId;
  doc.fichierId = upload.id as mongoose.Types.ObjectId;
  doc.nomFichier = nomFichier;
  doc.mimeType = file.mimeType;
  doc.tailleOctets = file.buffer.length;
  doc.format = format;
  doc.taille = formatTaille(file.buffer.length);
  await doc.save();
  await removeFile(previous);
  return { ...doc.toJSON(), statut: contractStatut(doc.fin) };
}

export async function openFile(idResidence: string, id: string) {
  const doc = await DocumentSyndic.findOne({ _id: id, idResidence });
  if (!doc || !doc.fichierId) throw new AppError(404, "Aucun fichier joint à ce document");
  return {
    stream: bucket().openDownloadStream(doc.fichierId),
    mimeType: doc.mimeType || "application/octet-stream",
    nomFichier: doc.nomFichier || doc.nom,
    taille: doc.tailleOctets ?? 0,
  };
}

// Used when a whole residence is deleted.
export async function removeDocumentFiles(ids: mongoose.Types.ObjectId[]): Promise<void> {
  for (const id of ids) await removeFile(id);
}
