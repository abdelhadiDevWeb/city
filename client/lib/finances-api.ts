import { apiRequest } from "./api";
import { cachedFetch, invalidateTags } from "./cache";

export type Impaye = {
  id: string;
  logement: string;
  resident: string;
  telephone: string;
  moisImpayes: number;
  totalDu: number;
  dernierReglement: string;
};

export type Paiement = {
  id: string;
  date: string;
  dateIso?: string;
  logement: string;
  resident: string;
  telephone?: string;
  mode: string;
  reference: string;
  montant: number;
  encaissePar?: string;
};

export type Depense = {
  id: string;
  date: string;
  categorie: string;
  fournisseur: string;
  description: string;
  statut: "Payée" | "À payer" | "En retard" | "En attente";
  montant: number;
};

export type Facture = {
  id: string;
  fournisseur: string;
  service: string;
  periode: string;
  echeance: string;
  statut: "Payée" | "À payer" | "En retard";
  montant: number;
};

export type FinancesData = {
  impayes: Impaye[];
  paiements: Paiement[];
  depenses: Depense[];
  factures: Facture[];
};

export async function getFinances(forceRefresh = false): Promise<FinancesData> {
  return cachedFetch("/finances", () => apiRequest<FinancesData>("/finances"), {
    tags: ["finances", "dashboard"],
    forceRefresh,
  });
}

export async function encaisserCharge(id: string, input?: { modePaiement?: string; reference?: string }): Promise<void> {
  await apiRequest(`/finances/encaisser/${encodeURIComponent(id)}`, { method: "POST", body: input ?? {} });
  invalidateTags(["finances", "dashboard"]);
}

export async function createPaiement(input: {
  logement: string;
  resident: string;
  telephone: string;
  montant: number;
  modePaiement: string;
  reference?: string;
}): Promise<void> {
  await apiRequest("/finances/paiements", { method: "POST", body: input });
  invalidateTags(["finances", "dashboard"]);
}

export async function createDepense(input: {
  categorie: string;
  fournisseur: string;
  service?: string;
  description: string;
  montant: number;
  statut: "Payée" | "À payer" | "En retard" | "En attente";
  echeance?: string;
  periode?: string;
  typeDepense?: "depense" | "facture";
}): Promise<void> {
  await apiRequest("/finances/depenses", { method: "POST", body: input });
  invalidateTags(["finances", "dashboard"]);
}

export async function payerFacture(id: string): Promise<void> {
  await apiRequest(`/finances/factures/${encodeURIComponent(id)}/payer`, { method: "POST" });
  invalidateTags(["finances", "dashboard"]);
}

export type GenerationResult = { generated: number; dejaExistants: number; sansProprietaire: number; periode: string; libelle: string };

// `periode` is a calendar month, "2026-11". Running it twice for the same month never bills twice.
export async function genererCharges(periode: string): Promise<GenerationResult> {
  const res = await apiRequest<GenerationResult>("/finances/generer", { method: "POST", body: { periode } });
  invalidateTags(["finances", "dashboard"]);
  return res;
}

export async function updateDepense(id: string, input: { categorie?: string; fournisseur?: string; description?: string; montant?: number; statut?: "Payée" | "À payer" | "En retard" | "En attente" }): Promise<void> {
  await apiRequest(`/finances/depenses/${encodeURIComponent(id)}`, { method: "PUT", body: input });
  invalidateTags(["finances", "dashboard"]);
}

export async function deleteDepense(id: string): Promise<void> {
  await apiRequest(`/finances/depenses/${encodeURIComponent(id)}`, { method: "DELETE" });
  invalidateTags(["finances", "dashboard"]);
}

export async function updateCharge(id: string, input: { statut?: "Payée" | "À payer" | "En retard"; montant?: number }): Promise<void> {
  await apiRequest(`/finances/charges/${encodeURIComponent(id)}`, { method: "PUT", body: input });
  invalidateTags(["finances", "dashboard"]);
}

export async function deleteCharge(id: string): Promise<void> {
  await apiRequest(`/finances/charges/${encodeURIComponent(id)}`, { method: "DELETE" });
  invalidateTags(["finances", "dashboard"]);
}
