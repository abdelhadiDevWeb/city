import { audit } from "../services/audit.service";
import * as documentsService from "../services/documents.service";
import { assertResidenceWriter, staffScope } from "../services/scope.service";
import { AppError, asyncHandler } from "../utils/AppError";

// Documents belong to the residence: everyone on its staff reads them, only the admin changes them.

export const getDocuments = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  res.status(200).json({ ok: true, ...(await documentsService.getDocuments(scope.idResidence)) });
});

export const createDocument = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const doc = await documentsService.createDocument(scope.idResidence, req.body);
  res.status(201).json({ ok: true, document: doc });
});

export const updateDocument = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const doc = await documentsService.updateDocument(scope.idResidence, req.params.id as string, req.body);
  res.status(200).json({ ok: true, document: doc });
});

export const deleteDocument = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  const { doc } = await documentsService.deleteDocument(scope.idResidence, req.params.id as string);
  // A document whose file was refused is removed at once by the screen: nothing worth recording.
  if (doc.fichierId || doc.typeDoc === "contrat") await audit(req, { action: "document.delete", targetType: "DocumentSyndic", targetId: req.params.id as string, idResidence: scope.idResidence, summary: `${doc.typeDoc === "contrat" ? "Contrat" : "Document"} supprimé : ${doc.nom}` });
  res.status(200).json({ ok: true });
});

// Raw upload: body is the file itself (application/octet-stream); name and type in headers.
export const uploadFile = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  assertResidenceWriter(scope);
  if (!Buffer.isBuffer(req.body)) throw new AppError(400, "Envoyez le fichier en application/octet-stream");
  const mimeType = String(req.get("x-file-type") ?? "").toLowerCase();
  let nomFichier = "document";
  try {
    nomFichier = decodeURIComponent(String(req.get("x-file-name") ?? "document"));
  } catch {
    // Keep the default name.
  }
  const doc = await documentsService.attachFile(scope.idResidence, req.params.id as string, { buffer: req.body, mimeType, nomFichier });
  await audit(req, {
    action: "document.fichier",
    targetType: "DocumentSyndic",
    targetId: req.params.id as string,
    idResidence: scope.idResidence,
    summary: `Fichier joint : ${doc.nomFichier} (${doc.taille})`,
  });
  res.status(200).json({ ok: true, document: doc });
});

export const downloadFile = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  const file = await documentsService.openFile(scope.idResidence, req.params.id as string);
  res.setHeader("Content-Type", file.mimeType);
  if (file.taille) res.setHeader("Content-Length", String(file.taille));
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.nomFichier)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  file.stream.on("error", () => {
    if (!res.headersSent) res.status(404).json({ ok: false, message: "Fichier introuvable" });
    else res.end();
  });
  file.stream.pipe(res);
});
