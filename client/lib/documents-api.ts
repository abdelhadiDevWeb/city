import { ApiError, apiRaw, apiRequest, downloadFromApi } from "./api";
import { cachedFetch, invalidateTags } from "./cache";

export type Contrat = {
  id: string;
  objet: string;
  prestataire: string;
  debut: string;
  fin: string;
  statut: "Actif" | "Expire bientôt" | "Expiré";
  montantAnnuel: number;
  fichier: AttachedFile;
};

// The file attached to a document or contract, when there is one.
export type AttachedFile = { nom: string; type: string; taille: number } | null;

export type DocumentResidence = {
  id: string;
  nom: string;
  categorie: string;
  format: string;
  taille: string;
  ajouteLe: string;
  fichier: AttachedFile;
};

export type DocumentsData = {
  contrats: Contrat[];
  documentsResidence: DocumentResidence[];
};

export async function getDocuments(forceRefresh = false): Promise<DocumentsData> {
  return cachedFetch("/documents", () => apiRequest<DocumentsData>("/documents"), {
    tags: ["documents", "dashboard"],
    forceRefresh,
  });
}

export async function createDocument(input: {
  typeDoc: "contrat" | "document";
  nom: string;
  objet?: string;
  prestataire?: string;
  debut?: string;
  fin?: string;
  montantAnnuel?: number;
  categorie?: string;
}): Promise<{ id: string }> {
  const { document: created } = await apiRequest<{ document: { id?: string; _id?: string } }>("/documents", { method: "POST", body: input });
  invalidateTags(["documents", "dashboard"]);
  return { id: String(created.id ?? created._id) };
}

export async function updateDocument(
  id: string,
  input: {
    nom?: string;
    objet?: string;
    prestataire?: string;
    debut?: string;
    fin?: string;
    montantAnnuel?: number;
    categorie?: string;
  },
): Promise<void> {
  await apiRequest(`/documents/${encodeURIComponent(id)}`, { method: "PUT", body: input });
  invalidateTags(["documents", "dashboard"]);
}

export async function deleteDocument(id: string): Promise<void> {
  await apiRequest(`/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  invalidateTags(["documents", "dashboard"]);
}

export const ACCEPTED_FILES = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx";
export const MAX_FILE_MB = 10;

// Attaches (or replaces) the file of a document. The server checks type, size and content.
export async function uploadDocumentFile(id: string, file: File): Promise<void> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new ApiError(413, `Fichier trop volumineux (${MAX_FILE_MB} Mo max)`);
  await apiRaw(`/documents/${encodeURIComponent(id)}/fichier`, {
    method: "PUT",
    rawBody: file,
    headers: {
      "content-type": "application/octet-stream",
      "x-file-type": file.type || "application/octet-stream",
      "x-file-name": encodeURIComponent(file.name),
    },
  });
  invalidateTags(["documents", "dashboard"]);
}

export function downloadDocumentFile(id: string, nom: string): Promise<void> {
  return downloadFromApi(`/documents/${encodeURIComponent(id)}/fichier`, nom);
}
