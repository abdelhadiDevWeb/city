import { apiRequest } from "./api";
import { cachedFetch, invalidateTags } from "./cache";

// "2026-12" → "décembre 2026"
export function moisLabel(periode: string | null | undefined, locale = "fr"): string {
  const m = /^(\d{4})-(\d{2})$/.exec(periode ?? "");
  if (!m) return "";
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-GB" : "fr-FR", { month: "long", year: "numeric" });
}

export type Impaye = {
  id: string;
  logement: string;
  resident: string;
  telephone: string;
  moisImpayes: number;
  totalDu: number;
  dernierReglement: string;
  idUser?: string | null;
  periode?: string | null;
  dejaPaye?: number;
  createdAt?: string;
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
  periode?: string | null;
  acompte?: boolean;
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
  // Only the latest few: the others come one page at a time (getPaiements).
  derniersPaiements: Paiement[];
  // Every payment ever recorded, counted by the server.
  totaux: { encaisse: number; nombre: number; parCarte: number };
  // This month: what came in (whatever month it settles), and how many billed flats owe nothing more.
  mois: { recu: number; logements: number; payes: number };
  depenses: Depense[];
  factures: Facture[];
};

// Rounded to the cent: 100.1 + 200.2 is 300.29999999999995 in floating point.
const round2 = (n: number) => Math.round(n * 100) / 100;
const total = (rows: { montant: number }[]) => round2(rows.reduce((sum, r) => sum + r.montant, 0));

// The residence's money, same rule as the "synthèse" report (server/services/rapports.service.ts):
// the treasury is what was collected minus what was actually paid, expenses and supplier invoices
// alike. Amounts still owed never reduce it. tauxRecouvrement is null while nothing has been billed.
export function financeTotals({ impayes, totaux, depenses, factures }: FinancesData) {
  const operations = [...depenses, ...factures];
  const restantes = operations.filter((o) => o.statut !== "Payée");
  const encaisse = totaux.encaisse;
  const impaye = round2(impayes.reduce((sum, i) => sum + i.totalDu, 0));
  const paye = total(operations.filter((o) => o.statut === "Payée"));
  const appele = round2(encaisse + impaye);
  return {
    encaisse,
    impaye,
    appele,
    paye,
    resteAPayer: total(restantes),
    nombreAPayer: restantes.length,
    solde: round2(encaisse - paye),
    tauxRecouvrement: appele > 0 ? Math.round((encaisse / appele) * 100) : null,
  };
}

export type FiltrePaiements = { recherche?: string; mode?: "carte" | "autre"; debut?: string; fin?: string };

export async function getPaiements(page: number, limite: number, filtre: FiltrePaiements): Promise<{ paiements: Paiement[]; total: number }> {
  const query = new URLSearchParams({ page: String(page), limite: String(limite) });
  for (const [cle, valeur] of Object.entries(filtre)) if (valeur) query.set(cle, valeur);
  return apiRequest(`/finances/paiements?${query}`);
}

// For a file or a printout: every payment of the filter, fetched in large pages.
export async function getTousPaiements(filtre: FiltrePaiements): Promise<Paiement[]> {
  const limite = 2000;
  const tous: Paiement[] = [];
  for (let page = 0; ; page++) {
    const { paiements, total: nombre } = await getPaiements(page, limite, filtre);
    tous.push(...paiements);
    if (paiements.length < limite || tous.length >= nombre) return tous;
  }
}

export async function getFinances(forceRefresh = false, idResidence?: string): Promise<FinancesData> {
  const path = idResidence ? `/finances?idResidence=${encodeURIComponent(idResidence)}` : "/finances";
  return cachedFetch(path, () => apiRequest<FinancesData>(path), {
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

export type DetteResident = { key: string; logement: string; resident: string; total: number; mois: Impaye[] };

// What each resident owes for their flat, oldest month first: the order the server settles them in.
export function dettesParResident(impayes: Impaye[]): DetteResident[] {
  const groups = new Map<string, DetteResident>();
  for (const i of impayes) {
    const key = `${i.idUser}|${i.logement}`;
    const group = groups.get(key) ?? { key, logement: i.logement, resident: i.resident, total: 0, mois: [] };
    group.mois.push(i);
    group.total = round2(group.total + i.totalDu);
    groups.set(key, group);
  }
  const mois = (i: Impaye) => i.periode ?? i.createdAt?.slice(0, 7) ?? "";
  for (const g of groups.values()) g.mois.sort((a, b) => mois(a).localeCompare(mois(b)) || (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  return [...groups.values()].sort((a, b) => a.logement.localeCompare(b.logement, "fr", { numeric: true }));
}

// How an amount is shared between those months: what each one still owes afterwards.
export function resteParMois(mois: Impaye[], montant: number): number[] {
  let left = round2(montant);
  return mois.map((m) => {
    const part = Math.min(m.totalDu, left);
    left = round2(left - part);
    return round2(m.totalDu - part);
  });
}

export type Reglement = { logement: string; resident: string; montant: number; resteDu: number };

export async function reglerDettes(input: { idCharges: string[]; montant: number; modePaiement: string; reference?: string }): Promise<Reglement> {
  const res = await apiRequest<{ reglement: Reglement }>("/finances/reglements", { method: "POST", body: input });
  invalidateTags(["finances", "dashboard"]);
  return res.reglement;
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

export async function updateDepense(id: string, input: { categorie?: string; fournisseur?: string; description?: string; service?: string; montant?: number; statut?: "Payée" | "À payer" | "En retard" | "En attente" }): Promise<void> {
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

// `statut` is what the row showed: the server refuses if it changed meanwhile (e.g. a double click).
export async function deleteCharge(id: string, statut: "paye" | "impaye"): Promise<void> {
  await apiRequest(`/finances/charges/${encodeURIComponent(id)}?statut=${statut}`, { method: "DELETE" });
  invalidateTags(["finances", "dashboard"]);
}
