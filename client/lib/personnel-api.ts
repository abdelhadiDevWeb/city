import { apiRequest } from "./api";
import { cachedFetch, invalidateTags } from "./cache";

export type Employe = {
  id: string;
  nom: string;
  poste: string;
  statut: "En service" | "Repos" | "Congé";
  telephone: string;
  horaire: string;
};

export type Tache = {
  id: string;
  titre: string;
  assigneA: string;
  lieu: string;
  echeance: string;
  statut: "À faire" | "En cours" | "Terminée";
  urgente: boolean;
};

export type PersonnelData = {
  personnel: Employe[];
  taches: Tache[];
};

// Super Admin only: the residence every personnel write goes to. Admins and sub-admins
// never need it, since the server always uses their own residence.
let scopeResidenceId: string | null = null;

export function setPersonnelResidence(idResidence: string | null): void {
  scopeResidenceId = idResidence;
}

function scoped(path: string, idResidence: string | null = scopeResidenceId): string {
  return idResidence ? `${path}?idResidence=${encodeURIComponent(idResidence)}` : path;
}

// Without `idResidence`, a Super Admin gets the staff of every residence (read-only overview).
export async function getPersonnel(forceRefresh = false, idResidence?: string): Promise<PersonnelData> {
  const path = scoped("/personnel", idResidence ?? null);
  return cachedFetch(path, () => apiRequest<PersonnelData>(path), {
    tags: ["personnel", "dashboard"],
    forceRefresh,
  });
}

export async function createTache(input: {
  titre: string;
  assigneA: string;
  // The incident it was created for: closing the incident finishes the task.
  idIncident?: string;
  lieu: string;
  echeance: string;
  urgente?: boolean;
}): Promise<void> {
  await apiRequest(scoped("/personnel/taches"), { method: "POST", body: input });
  invalidateTags(["personnel", "dashboard"]);
}

export async function updateTacheStatut(id: string, statut: "À faire" | "En cours" | "Terminée"): Promise<void> {
  await apiRequest(scoped(`/personnel/taches/${encodeURIComponent(id)}/statut`), { method: "PATCH", body: { statut } });
  invalidateTags(["personnel", "dashboard"]);
}

export async function createPersonnel(input: { nom: string; poste: string; statut?: "En service" | "Repos" | "Congé"; telephone?: string; horaire?: string }): Promise<void> {
  await apiRequest(scoped("/personnel"), { method: "POST", body: input });
  invalidateTags(["personnel", "dashboard"]);
}

export async function updatePersonnel(id: string, input: { nom?: string; poste?: string; statut?: "En service" | "Repos" | "Congé"; telephone?: string; horaire?: string }): Promise<void> {
  await apiRequest(scoped(`/personnel/${encodeURIComponent(id)}`), { method: "PUT", body: input });
  invalidateTags(["personnel", "dashboard"]);
}

export async function deletePersonnel(id: string): Promise<void> {
  await apiRequest(scoped(`/personnel/${encodeURIComponent(id)}`), { method: "DELETE" });
  invalidateTags(["personnel", "dashboard"]);
}

export async function updateTache(id: string, input: { titre?: string; assigneA?: string; lieu?: string; echeance?: string; statut?: "À faire" | "En cours" | "Terminée"; urgente?: boolean }): Promise<void> {
  await apiRequest(scoped(`/personnel/taches/${encodeURIComponent(id)}`), { method: "PUT", body: input });
  invalidateTags(["personnel", "dashboard"]);
}

export async function deleteTache(id: string): Promise<void> {
  await apiRequest(scoped(`/personnel/taches/${encodeURIComponent(id)}`), { method: "DELETE" });
  invalidateTags(["personnel", "dashboard"]);
}
