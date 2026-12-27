import mongoose from "mongoose";
import { Annonce } from "../models/Annonce";
import { Batiment } from "../models/Batiment";
import { broadcastNotification } from "../socket";
import { AppError } from "../utils/AppError";
import { dispatchMobilePushForResidence } from "./push.service";
import { assertCanEditRecord, visibleToScope, type StaffScope } from "./scope.service";
import { trustedFilter } from "../utils/mongo";

type Niveau = "critique" | "attention" | "info";
type AnnonceDoc = InstanceType<typeof Annonce>;

function toLists(items: AnnonceDoc[], batimentNom: Map<string, string>) {
  const batiment = (a: AnnonceDoc) => (a.idBatiment ? { id: String(a.idBatiment), nom: batimentNom.get(String(a.idBatiment)) ?? "" } : null);
  const annonces = items
    .filter((a) => !a.isAlerte)
    .map((a) => ({
      id: String(a._id),
      titre: a.titre,
      contenu: a.contenu,
      audience: a.audience,
      canaux: a.canaux,
      date: a.date,
      epinglee: a.epinglee,
      batiment: batiment(a),
      createdAt: a.createdAt?.toISOString(),
    }));
  const alertes = items
    .filter((a) => a.isAlerte)
    .map((a) => ({
      id: String(a._id),
      titre: a.titre,
      detail: a.contenu,
      niveau: (a.niveauAlerte || "info") as Niveau,
      audience: a.audience,
      canaux: a.canaux,
      date: a.date,
      batiment: batiment(a),
      createdAt: a.createdAt?.toISOString(),
    }));
  return { annonces, alertes };
}

async function batimentNames(idResidence: string) {
  const batiments = await Batiment.find({ idResidence });
  return new Map(batiments.map((b) => [String(b._id), b.nom]));
}

// Staff view: an admin sees everything, a sub-admin residence-wide items plus their building's.
export async function getAnnonces(scope: StaffScope) {
  const [items, noms] = await Promise.all([
    Annonce.find(visibleToScope(scope)).sort({ epinglee: -1, createdAt: -1 }),
    batimentNames(scope.idResidence),
  ]);
  return toLists(items, noms);
}

// Resident view: residence-wide items plus the ones for their own building.
export async function getAnnoncesForResident(idResidence: string, idBatiment?: string | null) {
  const filter: Record<string, unknown> = { idResidence: new mongoose.Types.ObjectId(idResidence) };
  filter.$or = idBatiment ? [{ idBatiment: null }, { idBatiment: new mongoose.Types.ObjectId(idBatiment) }] : [{ idBatiment: null }];
  const [items, noms] = await Promise.all([
    Annonce.find(trustedFilter(filter)).sort({ epinglee: -1, createdAt: -1 }).limit(200),
    batimentNames(idResidence),
  ]);
  return toLists(items, noms);
}

// A sub-admin always publishes for their building; an admin for the whole residence or a chosen building.
async function resolveBatiment(scope: StaffScope, requested?: string | null): Promise<string | null> {
  if (scope.role === "sub_admin") return scope.idBatiment!;
  if (!requested) return null;
  if (!(await Batiment.exists({ _id: requested, idResidence: scope.idResidence }))) {
    throw new AppError(404, "Bâtiment introuvable dans cette résidence");
  }
  return requested;
}

function publish(scope: StaffScope, annonce: AnnonceDoc, rappel: boolean) {
  const idResidence = scope.idResidence;
  const idBatiment = annonce.idBatiment ? String(annonce.idBatiment) : null;
  broadcastNotification(
    idResidence,
    {
      id: String(annonce._id),
      titre: rappel ? `[Rappel] ${annonce.titre}` : annonce.titre,
      detail: annonce.contenu,
      isAlerte: Boolean(annonce.isAlerte),
      niveau: (annonce.niveauAlerte || "info") as Niveau,
      audience: annonce.audience,
      canaux: annonce.canaux,
      date: annonce.date,
      idResidence,
      webUrl: annonce.isAlerte ? "/dashboard/annonces?tab=alertes" : "/dashboard/annonces",
      mobileRoute: "/notifications",
      kind: annonce.isAlerte ? "alerte" : "annonce",
    },
    idBatiment,
  );
  void dispatchMobilePushForResidence(
    idResidence,
    { id: String(annonce._id), titre: annonce.titre, detail: annonce.contenu, isAlerte: Boolean(annonce.isAlerte), isRappel: rappel },
    { idBatiment },
  );
}

export async function createAnnonce(
  scope: StaffScope,
  input: {
    titre: string;
    contenu: string;
    audience?: string;
    canaux?: string[];
    epinglee?: boolean;
    isAlerte?: boolean;
    niveauAlerte?: Niveau;
    idBatiment?: string | null;
  },
) {
  const idBatiment = await resolveBatiment(scope, input.idBatiment);
  // The audience label must say who really receives it: a building-scoped message never
  // reads "all residents", whatever default the form sent.
  let audience = input.audience?.trim() || "Tous les résidents";
  if (idBatiment && (!input.audience?.trim() || /^(tous les résidents|all residents|جميع السكان)$/i.test(audience))) {
    const batiment = await Batiment.findById(idBatiment);
    audience = `Résidents du bâtiment ${batiment?.nom ?? ""}`.trim();
  }
  const annonce = await Annonce.create({
    idResidence: scope.idResidence,
    idBatiment,
    titre: input.titre,
    contenu: input.contenu,
    audience,
    canaux: input.canaux?.length ? input.canaux : ["Application", "Affichage"],
    date: new Date().toLocaleDateString("fr-FR"),
    epinglee: input.epinglee ?? false,
    isAlerte: input.isAlerte ?? false,
    niveauAlerte: input.niveauAlerte || "info",
  });
  publish(scope, annonce, false);
  return annonce.toJSON();
}

async function findEditable(scope: StaffScope, id: string): Promise<AnnonceDoc> {
  const annonce = await Annonce.findOne({ _id: id, idResidence: scope.idResidence });
  if (!annonce) throw new AppError(404, "Annonce introuvable");
  assertCanEditRecord(scope, annonce.idBatiment);
  return annonce;
}

export async function renvoyerAnnonce(scope: StaffScope, id: string) {
  const annonce = await findEditable(scope, id);
  annonce.date = `Renvoyée le ${new Date().toLocaleDateString("fr-FR")}`;
  await annonce.save();
  publish(scope, annonce, true);
  return annonce.toJSON();
}

export async function updateAnnonce(
  scope: StaffScope,
  id: string,
  input: Partial<{
    titre: string;
    contenu: string;
    audience: string;
    canaux: string[];
    epinglee: boolean;
    isAlerte: boolean;
    niveauAlerte: Niveau;
  }>,
) {
  const annonce = await findEditable(scope, id);
  if (input.titre !== undefined) annonce.titre = input.titre;
  if (input.contenu !== undefined) annonce.contenu = input.contenu;
  if (input.audience !== undefined) annonce.audience = input.audience;
  if (input.canaux !== undefined) annonce.canaux = input.canaux;
  if (input.epinglee !== undefined) annonce.epinglee = input.epinglee;
  if (input.isAlerte !== undefined) annonce.isAlerte = input.isAlerte;
  if (input.niveauAlerte !== undefined) annonce.niveauAlerte = input.niveauAlerte;
  await annonce.save();
  return annonce.toJSON();
}

export async function deleteAnnonce(scope: StaffScope, id: string) {
  const annonce = await findEditable(scope, id);
  await annonce.deleteOne();
  return { ok: true };
}

export async function createAlerte(
  scope: StaffScope,
  input: { titre: string; detail: string; niveau?: Niveau; audience?: string; canaux?: string[]; idBatiment?: string | null },
) {
  return createAnnonce(scope, {
    titre: input.titre,
    contenu: input.detail,
    isAlerte: true,
    niveauAlerte: input.niveau || "info",
    audience: input.audience,
    canaux: input.canaux?.length ? input.canaux : ["Application", "Notification Push"],
    idBatiment: input.idBatiment,
  });
}

export async function updateAlerte(
  scope: StaffScope,
  id: string,
  input: { titre?: string; detail?: string; niveau?: Niveau; audience?: string; canaux?: string[] },
) {
  return updateAnnonce(scope, id, {
    titre: input.titre,
    contenu: input.detail,
    niveauAlerte: input.niveau,
    audience: input.audience,
    canaux: input.canaux,
  });
}
