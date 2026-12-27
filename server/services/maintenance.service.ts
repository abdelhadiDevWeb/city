import mongoose from "mongoose";
import { Appartement } from "../models/Appartement";
import { Batiment } from "../models/Batiment";
import { Depense } from "../models/Depense";
import { Incident, type IncidentDocument } from "../models/Incident";
import { Tache } from "../models/Tache";
import { User } from "../models/User";
import { broadcastNotification, notifyStaff, notifyUser } from "../socket";
import { AppError } from "../utils/AppError";
import { dispatchMobilePushForResidence } from "./push.service";
import { assertImageOwnedBy, deleteImage } from "./postImages.service";
import { trustedFilter } from "../utils/mongo";
import { assertCanEditRecord, visibleToScope, type StaffScope } from "./scope.service";

type Priorite = "Haute" | "Moyenne" | "Basse";
type Statut = "Nouveau" | "En cours" | "Résolu" | "Planifié";

const today = () => new Date().toLocaleDateString("fr-FR");

export async function getMaintenance(scope: StaffScope) {
  const [allIncidents, batiments] = await Promise.all([
    Incident.find(visibleToScope(scope)).sort({ createdAt: -1 }),
    Batiment.find({ idResidence: scope.idResidence }),
  ]);
  const batimentNom = new Map(batiments.map((b) => [String(b._id), b.nom]));
  const batimentOf = (i: IncidentDocument) => (i.idBatiment ? { id: String(i.idBatiment), nom: batimentNom.get(String(i.idBatiment)) ?? "" } : null);

  const activeIncidents = allIncidents
    .filter((i) => !i.isPanneEquipement && i.statut !== "Résolu")
    .map((i) => ({
      id: String(i._id),
      titre: i.titre,
      description: i.description,
      lieu: i.lieu,
      signaleLe: i.signaleLe,
      priorite: i.priorite,
      prestataire: i.prestataire,
      statut: i.statut,
      signalePar: i.signalePar,
      signaleParResident: Boolean(i.idUser),
      batiment: batimentOf(i),
      photoUrl: i.photoUrl || "",
    }));

  const pannes = allIncidents
    .filter((i) => i.isPanneEquipement && i.statut !== "Résolu")
    .map((i) => ({
      id: String(i._id),
      equipement: i.equipement || i.titre,
      lieu: i.lieu,
      depuis: i.signaleLe,
      prestataire: i.prestataire,
      statut: i.statut,
      batiment: batimentOf(i),
      photoUrl: i.photoUrl || "",
    }));

  const historique = allIncidents
    .filter((i) => i.statut === "Résolu")
    .map((i) => ({
      id: String(i._id),
      titre: i.titre,
      lieu: i.lieu,
      clotureLe: i.clotureLe || "Récemment",
      prestataire: i.prestataire,
      cout: i.cout,
      batiment: batimentOf(i),
      photoUrl: i.photoUrl || "",
    }));

  return {
    incidents: activeIncidents,
    pannesEquipement: pannes,
    historiqueInterventions: historique,
  };
}

// The building an incident is filed under: always the sub-admin's own; for an admin, the one
// they picked (checked against the residence) or none for common areas.
async function resolveBatiment(scope: StaffScope, requested?: string | null): Promise<string | null> {
  if (scope.role === "sub_admin") return scope.idBatiment!;
  if (!requested) return null;
  const ok = await Batiment.exists({ _id: requested, idResidence: scope.idResidence });
  if (!ok) throw new AppError(404, "Bâtiment introuvable dans cette résidence");
  return requested;
}

function announce(idResidence: string, idBatiment: string | null, incident: IncidentDocument) {
  const isAlerte = incident.priorite === "Haute";
  const titre = isAlerte ? `🚨 [Maintenance Urgente] ${incident.titre}` : `🔧 [Maintenance] ${incident.titre}`;
  const detail = `${incident.lieu} · Priorité: ${incident.priorite}${incident.prestataire && incident.prestataire !== "À désigner" ? ` · Prestataire: ${incident.prestataire}` : ""}`;

  broadcastNotification(
    idResidence,
    {
      id: String(incident._id),
      titre,
      detail,
      isAlerte,
      niveau: isAlerte ? "critique" : incident.priorite === "Moyenne" ? "attention" : "info",
      audience: idBatiment ? "Résidents du bâtiment" : "Tous les résidents",
      canaux: ["Application"],
      date: incident.signaleLe,
      idResidence,
      webUrl: "/dashboard/maintenance",
      mobileRoute: "/notifications",
      kind: "maintenance",
    },
    idBatiment,
  );

  void dispatchMobilePushForResidence(
    idResidence,
    { id: String(incident._id), titre, detail, isAlerte, kind: "maintenance", route: "/notifications" },
    { idBatiment },
  );
}

export type FraisReparation = { montant: number; fournisseur: string };

// The cost of a finished repair is an expense of the residence, so it counts in Finances, the
// reports and the residents' accounts. One expense per incident: a corrected cost updates it.
// A sub-admin does not manage the residence's money: their cost waits for the admin as "À payer".
async function enregistrerFrais(scope: StaffScope, incident: IncidentDocument, dejaPaye = true): Promise<FraisReparation | null> {
  const lien = { idIncident: incident._id };
  if (!(incident.cout > 0)) {
    await Depense.deleteOne(lien);
    return null;
  }
  const paye = dejaPaye && scope.role !== "sub_admin";
  const frais = { montant: incident.cout, fournisseur: incident.prestataire && incident.prestataire !== "À désigner" ? incident.prestataire : "Non précisé" };
  await Depense.updateOne(
    lien,
    {
      $set: { ...frais, description: incident.titre },
      // No `payeLe`: the expense belongs to the month of its own date, even for an old repair.
      $setOnInsert: { idResidence: incident.idResidence, date: incident.clotureLe || today(), echeance: incident.clotureLe || today(), categorie: "Entretien & Réparations", periode: "Courante", typeDepense: "depense", statut: paye ? "Payée" : "À payer" },
    },
    { upsert: true, runValidators: true },
  );
  return frais;
}

// A closed incident finishes the tasks that were created for it.
async function terminerTaches(incident: IncidentDocument) {
  await Tache.updateMany(trustedFilter({ idIncident: incident._id, idResidence: incident.idResidence, statut: { $ne: "Terminée" as const } }), { $set: { statut: "Terminée" } });
}

export async function createIncident(
  scope: StaffScope,
  input: {
    titre: string;
    description?: string;
    lieu: string;
    signalePar: string;
    priorite: Priorite;
    prestataire?: string;
    isPanneEquipement?: boolean;
    equipement?: string;
    cout?: number;
    statut?: Statut;
    photoUrl?: string;
    clotureLe?: string;
    idBatiment?: string | null;
    coutPaye?: boolean;
  },
) {
  const idBatiment = await resolveBatiment(scope, input.idBatiment);
  const now = today();
  const incident = await Incident.create({
    idResidence: scope.idResidence,
    idBatiment,
    titre: input.titre,
    description: input.description || "",
    lieu: input.lieu,
    signalePar: input.signalePar,
    signaleLe: now,
    priorite: input.priorite,
    prestataire: input.prestataire || "À désigner",
    statut: input.statut || "Nouveau",
    cout: input.cout || 0,
    isPanneEquipement: input.isPanneEquipement ?? false,
    equipement: input.equipement || "",
    photoUrl: input.photoUrl || "",
    clotureLe: input.clotureLe || (input.statut === "Résolu" ? now : undefined),
  });
  const frais = incident.statut === "Résolu" ? await enregistrerFrais(scope, incident, input.coutPaye) : null;
  announce(scope.idResidence, idBatiment, incident);
  return { incident: incident.toJSON(), frais };
}

async function findEditable(scope: StaffScope, incidentId: string): Promise<IncidentDocument> {
  const incident = await Incident.findOne({ _id: incidentId, idResidence: scope.idResidence });
  if (!incident) throw new AppError(404, "Incident introuvable");
  assertCanEditRecord(scope, incident.idBatiment);
  return incident;
}

// The closing date follows the status: set when resolved, removed when reopened.
function applyStatut(incident: IncidentDocument, statut: Statut) {
  incident.statut = statut;
  incident.clotureLe = statut === "Résolu" ? incident.clotureLe || today() : undefined;
}

// A resident who reported the incident hears about every status change.
async function notifyReporter(incident: IncidentDocument, previous: Statut) {
  if (!incident.idUser || incident.statut === previous) return;
  const label: Record<Statut, string> = {
    Nouveau: "a été enregistré",
    Planifié: "est planifié",
    "En cours": "est en cours de traitement",
    Résolu: "est résolu",
  };
  const titre = `🔧 Votre signalement « ${incident.titre} »`;
  const detail = `Votre signalement ${label[incident.statut]}.`;
  // Live for an open app, push for a closed one.
  notifyUser(String(incident.idUser), {
    id: String(incident._id),
    titre,
    detail,
    isAlerte: false,
    niveau: "info",
    audience: "Vous",
    canaux: ["Application"],
    date: today(),
    idResidence: String(incident.idResidence),
    webUrl: "/dashboard/maintenance",
    mobileRoute: "/signalements",
    kind: "maintenance",
  });
  void dispatchMobilePushForResidence(
    String(incident.idResidence),
    {
      id: String(incident._id),
      titre,
      detail,
      kind: "maintenance",
      route: "/signalements",
    },
    { userIds: [String(incident.idUser)] },
  );
}

export async function updateIncidentStatut(scope: StaffScope, incidentId: string, statut: Statut) {
  const incident = await findEditable(scope, incidentId);
  const previous = incident.statut;
  applyStatut(incident, statut);
  await incident.save();
  const frais = await apresCloture(scope, incident, previous, false);
  await notifyReporter(incident, previous);
  return { incident: incident.toJSON(), frais };
}

async function apresCloture(scope: StaffScope, incident: IncidentDocument, previous: Statut, coutModifie: boolean, coutPaye?: boolean) {
  if (incident.statut !== "Résolu") return null;
  const vientDEtreClos = previous !== "Résolu";
  if (vientDEtreClos) await terminerTaches(incident);
  return vientDEtreClos || coutModifie ? enregistrerFrais(scope, incident, coutPaye) : null;
}

export async function updateIncident(
  scope: StaffScope,
  incidentId: string,
  input: Partial<{
    titre: string;
    description: string;
    lieu: string;
    priorite: Priorite;
    prestataire: string;
    statut: Statut;
    cout: number;
    coutPaye: boolean;
    photoUrl: string;
  }>,
) {
  const incident = await findEditable(scope, incidentId);
  const previous = incident.statut;
  const coutModifie = input.cout !== undefined && input.cout !== incident.cout;
  if (input.titre !== undefined) incident.titre = input.titre;
  if (input.description !== undefined) incident.description = input.description;
  if (input.lieu !== undefined) incident.lieu = input.lieu;
  if (input.priorite !== undefined) incident.priorite = input.priorite;
  if (input.prestataire !== undefined) incident.prestataire = input.prestataire;
  if (input.cout !== undefined) incident.cout = input.cout;
  if (input.photoUrl !== undefined) incident.photoUrl = input.photoUrl;
  if (input.statut !== undefined) applyStatut(incident, input.statut);
  await incident.save();
  const frais = await apresCloture(scope, incident, previous, coutModifie, input.coutPaye);
  await notifyReporter(incident, previous);
  return { incident: incident.toJSON(), frais };
}

export async function deleteIncident(scope: StaffScope, incidentId: string) {
  const incident = await findEditable(scope, incidentId);
  await incident.deleteOne();
  if (incident.idUser) await deleteImage(incident.photoUrl);
  return { ok: true };
}

// ----------------------------------------------------------------------------------------
// Residents (mobile app)
// ----------------------------------------------------------------------------------------

export async function reportIncidentAsResident(
  userId: string,
  input: { titre: string; description?: string; lieu?: string; priorite?: Priorite; photoUrl?: string; partiesCommunes?: boolean },
) {
  const user = await User.findById(userId);
  if (!user || !user.idResidence) throw new AppError(403, "Aucune résidence attribuée");
  if (input.photoUrl) await assertImageOwnedBy(input.photoUrl, { userId, idResidence: String(user.idResidence) });
  const batiment = user.idBatiment ? await Batiment.findById(user.idBatiment) : null;
  const appartement = user.idAppartement ? await Appartement.findById(user.idAppartement) : null;
  const logement = batiment ? `Bâtiment ${batiment.nom}${appartement ? `, appt ${appartement.nom}` : ""}` : "Résidence";

  const idBatiment = input.partiesCommunes ? null : user.idBatiment ?? null;
  const incident = await Incident.create({
    idResidence: user.idResidence,
    idBatiment,
    idUser: user._id,
    titre: input.titre,
    description: input.description || "",
    lieu: input.lieu || (input.partiesCommunes ? "Parties communes" : logement),
    signalePar: `${user.prenom} ${user.nom} (résident)`,
    signaleLe: today(),
    priorite: input.priorite || "Moyenne",
    statut: "Nouveau",
    photoUrl: input.photoUrl || "",
  });

  // Staff only: other residents are informed once the syndic acts on it.
  notifyStaff(String(user.idResidence), {
    id: String(incident._id),
    titre: `📝 Nouveau signalement : ${incident.titre}`,
    detail: `${incident.lieu} · par ${user.prenom} ${user.nom}`,
    isAlerte: incident.priorite === "Haute",
    niveau: incident.priorite === "Haute" ? "critique" : "attention",
    audience: "Équipe de gestion",
    canaux: ["Application"],
    date: incident.signaleLe,
    idResidence: String(user.idResidence),
    webUrl: "/dashboard/maintenance",
    mobileRoute: "/notifications",
    kind: "maintenance",
  });

  return residentIncidentJson(incident);
}

function residentIncidentJson(i: IncidentDocument) {
  return {
    id: String(i._id),
    titre: i.titre,
    description: i.description,
    lieu: i.lieu,
    priorite: i.priorite,
    statut: i.statut,
    photoUrl: i.photoUrl || "",
    signaleLe: i.signaleLe,
    clotureLe: i.clotureLe ?? null,
    createdAt: i.createdAt?.toISOString(),
    updatedAt: i.updatedAt?.toISOString(),
  };
}

export async function incidentsOfResident(userId: string) {
  const incidents = await Incident.find({ idUser: new mongoose.Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(100);
  return incidents.map(residentIncidentJson);
}
