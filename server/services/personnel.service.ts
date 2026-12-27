import mongoose from "mongoose";
import { Incident } from "../models/Incident";
import { Personnel } from "../models/Personnel";
import { Tache } from "../models/Tache";
import { AppError } from "../utils/AppError";

export async function getPersonnel(idResidence: string) {
  if (!idResidence || !mongoose.Types.ObjectId.isValid(idResidence)) {
    return { personnel: [], taches: [] };
  }
  const resId = new mongoose.Types.ObjectId(idResidence);
  return personnelJson(resId);
}

// Every residence at once, for the Super Admin's read-only platform overview.
export async function getAllPersonnel() {
  return personnelJson(null);
}

async function personnelJson(resId: mongoose.Types.ObjectId | null) {
  const filter = resId ? { idResidence: resId } : {};
  const [staff, taches] = await Promise.all([
    Personnel.find(filter).sort({ nom: 1 }),
    Tache.find(filter).sort({ createdAt: -1 }),
  ]);

  return {
    personnel: staff.map((s) => ({
      id: String(s._id),
      nom: s.nom,
      poste: s.poste,
      statut: s.statut,
      telephone: s.telephone,
      horaire: s.horaire,
    })),
    taches: taches.map((t) => ({
      id: String(t._id),
      titre: t.titre,
      assigneA: t.assigneA,
      lieu: t.lieu,
      echeance: t.echeance,
      statut: t.statut,
      urgente: t.urgente,
      idPersonnel: t.idPersonnel ? String(t.idPersonnel) : null,
    })),
  };
}

export async function createTache(
  idResidence: string,
  input: {
    titre: string;
    assigneA?: string;
    idPersonnel?: string | null;
    idIncident?: string | null;
    lieu: string;
    echeance: string;
    urgente?: boolean;
  },
) {
  const staff = await assignee(idResidence, input.idPersonnel, input.assigneA);
  if (input.idIncident && !(await Incident.exists({ _id: input.idIncident, idResidence }))) throw new AppError(404, "Incident introuvable");
  const tache = await Tache.create({
    idResidence,
    titre: input.titre,
    ...staff,
    idIncident: input.idIncident || null,
    lieu: input.lieu,
    echeance: input.echeance,
    urgente: input.urgente ?? false,
    statut: "À faire",
  });
  return tache.toJSON();
}

export async function updateTacheStatut(idResidence: string, tacheId: string, statut: "À faire" | "En cours" | "Terminée") {
  const tache = await Tache.findOne({ _id: tacheId, idResidence });
  if (!tache) throw new AppError(404, "Tâche introuvable");
  tache.statut = statut;
  await tache.save();
  return tache.toJSON();
}

export async function createPersonnel(
  idResidence: string,
  input: { nom: string; poste: string; telephone: string; horaire: string; statut?: "En service" | "Repos" | "Congé" },
) {
  const staff = await Personnel.create({
    idResidence,
    nom: input.nom,
    poste: input.poste,
    telephone: input.telephone,
    horaire: input.horaire,
    statut: input.statut || "En service",
  });
  return staff.toJSON();
}

export async function updatePersonnel(
  idResidence: string,
  id: string,
  input: Partial<{ nom: string; poste: string; telephone: string; horaire: string; statut: "En service" | "Repos" | "Congé" }>,
) {
  const staff = await Personnel.findOne({ _id: id, idResidence });
  if (!staff) throw new AppError(404, "Personnel introuvable");
  if (input.nom !== undefined) staff.nom = input.nom;
  if (input.poste !== undefined) staff.poste = input.poste;
  if (input.telephone !== undefined) staff.telephone = input.telephone;
  if (input.horaire !== undefined) staff.horaire = input.horaire;
  if (input.statut !== undefined) staff.statut = input.statut;
  await staff.save();
  return staff.toJSON();
}

export async function deletePersonnel(idResidence: string, id: string) {
  const staff = await Personnel.findOneAndDelete({ _id: id, idResidence });
  if (!staff) throw new AppError(404, "Personnel introuvable");
  return { ok: true };
}

export async function updateTache(
  idResidence: string,
  tacheId: string,
  input: Partial<{ titre: string; assigneA: string; idPersonnel: string | null; lieu: string; echeance: string; urgente: boolean; statut: string }>,
) {
  const tache = await Tache.findOne({ _id: tacheId, idResidence });
  if (!tache) throw new AppError(404, "Tâche introuvable");
  if (input.titre !== undefined) tache.titre = input.titre;
  if (input.idPersonnel !== undefined || input.assigneA !== undefined) {
    const staff = await assignee(idResidence, input.idPersonnel, input.assigneA ?? tache.assigneA);
    tache.assigneA = staff.assigneA;
    tache.idPersonnel = staff.idPersonnel;
  }
  if (input.lieu !== undefined) tache.lieu = input.lieu;
  if (input.echeance !== undefined) tache.echeance = input.echeance;
  if (input.urgente !== undefined) tache.urgente = input.urgente;
  if (input.statut !== undefined) tache.statut = input.statut as any;
  await tache.save();
  return tache.toJSON();
}

export async function deleteTache(idResidence: string, tacheId: string) {
  const tache = await Tache.findOneAndDelete({ _id: tacheId, idResidence });
  if (!tache) throw new AppError(404, "Tâche introuvable");
  return { ok: true };
}

// A task is assigned to a staff member of the same residence (name kept for display),
// or to free text for an outside contractor.
async function assignee(idResidence: string, idPersonnel?: string | null, assigneA?: string) {
  if (idPersonnel) {
    const staff = await Personnel.findOne({ _id: idPersonnel, idResidence });
    if (!staff) throw new AppError(404, "Membre du personnel introuvable dans cette résidence");
    return { assigneA: staff.nom, idPersonnel: staff._id };
  }
  if (!assigneA?.trim()) throw new AppError(400, "Indiquez à qui la tâche est assignée");
  return { assigneA: assigneA.trim(), idPersonnel: null };
}
