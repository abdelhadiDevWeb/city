import { apiRequest } from "./api";
import { cachedFetch, invalidateTags } from "./cache";

export type Stats = {
  totaux: {
    residences: number;
    batiments: number;
    appartements: number;
    appartementsAvecProprietaire: number;
    admins: number;
    sousAdmins: number;
    superAdmins: number;
    users: number;
    formules: number;
    souscriptions: number;
    souscriptionsActives: number;
    souscriptionsPayees: number;
    souscriptionsImpayees: number;
  };
  revenus: { encaisse: number; enAttente: number };
  baseline: { residences: number; batiments: number; comptes: number };
  mensuel: { mois: string; residences: number; batiments: number; comptes: number; souscriptions: number; revenus: number }[];
  batimentsParResidence: { nom: string; batiments: number }[];
  abonnementsParFormule: { nom: string; souscriptions: number }[];
};

export type Formule = {
  id: string;
  nom: string;
  prix: number;
  duree: number;
  cible?: "admin" | "sub_admin";
  souscriptions: number;
  createdAt: string;
};

export type Souscription = {
  id: string;
  abonnement: { id: string; nom: string; prix: number; duree: number } | null;
  debut: string;
  fin: string;
  statutPaiement: boolean;
  modePaiement?: string;
  montantPaye?: number;
  notesPaiement?: string;
};

export type AdminAbonne = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  residence: { id: string; nom: string } | null;
  actif: boolean;
  souscriptions: Souscription[];
};

export type SousAdminAbonne = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  residence: { id: string; nom: string } | null;
  batiment: { id: string; nom: string } | null;
  actif: boolean;
  aJour: boolean;
  souscriptions: Souscription[];
};

export type SuperAdminAccount = { id: string; nomComplet: string; email: string; createdAt: string };

export async function getStats(forceRefresh = false): Promise<Stats> {
  return cachedFetch("/stats", () => apiRequest<Stats>("/stats"), {
    tags: ["stats", "dashboard"],
    forceRefresh,
  });
}

export async function listFormules(cible?: "admin" | "sub_admin", forceRefresh = false): Promise<Formule[]> {
  const query = cible ? `?cible=${encodeURIComponent(cible)}` : "";
  const key = `/abonnements${query}`;
  return cachedFetch(
    key,
    async () => {
      const res = await apiRequest<{ abonnements: Formule[] }>(key);
      return res.abonnements;
    },
    { tags: ["abonnements", "dashboard"], forceRefresh },
  );
}

export async function createFormule(input: { nom: string; prix: number; duree: number; cible?: "admin" | "sub_admin" }): Promise<void> {
  await apiRequest("/abonnements", { method: "POST", body: input });
  invalidateTags(["abonnements", "stats", "dashboard"]);
}

export async function listAdminsAbonnes(forceRefresh = false): Promise<AdminAbonne[]> {
  return cachedFetch(
    "/abonnements/admins",
    async () => {
      const res = await apiRequest<{ admins: AdminAbonne[] }>("/abonnements/admins");
      return res.admins;
    },
    { tags: ["abonnements", "dashboard"], forceRefresh },
  );
}

export async function listSousAdminsAbonnes(forceRefresh = false): Promise<SousAdminAbonne[]> {
  return cachedFetch(
    "/abonnements/sous-admins",
    async () => {
      const res = await apiRequest<{ sousAdmins: SousAdminAbonne[] }>("/abonnements/sous-admins");
      return res.sousAdmins;
    },
    { tags: ["abonnements", "dashboard"], forceRefresh },
  );
}

type LigneSuivi = { id: string; idCompte: string; nom: string; lieu: string | null };
export type SuiviAbonnement = LigneSuivi &
  (
    | { kind: "paiement"; souscription: Souscription; montant: number }
    | { kind: "aucun"; fin: string | null } // access closed; `fin`: when the last paid one ended
    | { kind: "fin"; fin: string }
  );

const JOUR = 86_400_000;

// Unpaid subscriptions still to come or running: the money the Super Admin is waiting for.
export const abonnementsAConfirmer = (souscriptions: Souscription[], now = Date.now()) =>
  souscriptions.filter((s) => !s.statutPaiement && new Date(s.fin).getTime() > now);

// What the Super Admin has to act on: payments to confirm, then closed accesses, then paid
// subscriptions ending within 30 days with nothing after them. `finPayee`: until when each
// account is paid without a gap, for those with access today (same rule as the server).
export function suiviAbonnements(admins: AdminAbonne[], sousAdmins: SousAdminAbonne[], now = Date.now()) {
  const t = (iso: string) => new Date(iso).getTime();
  const lignes: SuiviAbonnement[] = [];
  const finPayee = new Map<string, string>();
  const comptes = [
    ...admins.map((a) => ({ ...a, role: "admin" as const, lieu: a.residence?.nom ?? null })),
    ...sousAdmins.map((a) => ({ ...a, role: "sub_admin" as const, lieu: [a.batiment?.nom, a.residence?.nom].filter(Boolean).join(", ") || null })),
  ];
  for (const c of comptes) {
    const base = { idCompte: c.id, nom: `${c.prenom} ${c.nom}`, lieu: c.lieu };
    const payes = c.souscriptions.filter((s) => s.statutPaiement).sort((a, b) => t(a.debut) - t(b.debut));
    const aConfirmer = abonnementsAConfirmer(c.souscriptions, now);
    for (const s of aConfirmer) {
      lignes.push({ ...base, id: s.id, kind: "paiement", souscription: s, montant: s.montantPaye ?? s.abonnement?.prix ?? 0 });
    }

    let fin = payes.find((s) => t(s.debut) <= now && t(s.fin) > now)?.fin;
    for (const s of payes) if (fin && t(s.debut) <= t(fin) && t(s.fin) > t(fin)) fin = s.fin;
    if (fin) finPayee.set(c.id, fin);

    if (aConfirmer.length > 0) continue;
    if (fin) {
      if (t(fin) - now <= 30 * JOUR) lignes.push({ ...base, id: c.id, kind: "fin", fin });
    } else if (c.role === "admin" && c.residence && !payes.some((s) => t(s.debut) > now)) {
      // A sub-admin's access follows their Admin's subscription, so only an Admin is blocked here.
      lignes.push({ ...base, id: c.id, kind: "aucun", fin: payes.at(-1)?.fin ?? null });
    }
  }
  const ordre = { paiement: 0, aucun: 1, fin: 2 };
  lignes.sort((a, b) => ordre[a.kind] - ordre[b.kind] || (a.kind === "fin" && b.kind === "fin" ? t(a.fin) - t(b.fin) : 0));
  return { lignes, finPayee };
}

// The first day a new subscription can start: today, or the day the last one ends.
export function prochainDebut(souscriptions: Souscription[], now = new Date()): string {
  const aujourdhui = now.toLocaleDateString("en-CA");
  const fin = Math.max(0, ...souscriptions.map((s) => new Date(s.fin).getTime()));
  const jour = new Date(Math.ceil(fin / JOUR) * JOUR).toISOString().slice(0, 10);
  return jour > aujourdhui ? jour : aujourdhui;
}

export async function getSousAdminKPIs(): Promise<{ total: number; payes: number; impayes: number }> {
  return (await apiRequest<{ kpis: { total: number; payes: number; impayes: number } }>("/abonnements/sous-admins/kpis")).kpis;
}

export async function createSouscription(input: {
  idAdmin: string;
  idAbonnement: string;
  debut: string;
  statutPaiement: boolean;
  modePaiement?: string;
  montantPaye?: number;
  notesPaiement?: string;
}): Promise<void> {
  await apiRequest("/abonnements/souscriptions", { method: "POST", body: input });
  invalidateTags(["abonnements", "stats", "dashboard"]);
}

export async function setStatutPaiement(id: string, statutPaiement: boolean): Promise<void> {
  await apiRequest(`/abonnements/souscriptions/${encodeURIComponent(id)}`, { method: "PATCH", body: { statutPaiement } });
  invalidateTags(["abonnements", "stats", "dashboard"]);
}

// For an admin left without a residence (theirs was deleted).
export async function reassignAdmin(id: string, idResidence: string): Promise<void> {
  await apiRequest(`/admins/${encodeURIComponent(id)}/reassign`, { method: "POST", body: { idResidence } });
  invalidateTags(["abonnements", "residences", "stats", "dashboard"]);
}

export async function listSuperAdmins(): Promise<SuperAdminAccount[]> {
  return (await apiRequest<{ superAdmins: SuperAdminAccount[] }>("/super-admins")).superAdmins;
}

export async function createSuperAdmin(input: { nomComplet: string; email: string; password: string }): Promise<void> {
  await apiRequest("/super-admins", { method: "POST", body: input });
  invalidateTags(["super-admins", "stats", "dashboard"]);
}

export async function updateFormule(id: string, input: { nom?: string; prix?: number; duree?: number; cible?: "admin" | "sub_admin" }): Promise<void> {
  await apiRequest(`/abonnements/${encodeURIComponent(id)}`, { method: "PUT", body: input });
  invalidateTags(["abonnements", "stats", "dashboard"]);
}

export async function deleteFormule(id: string): Promise<void> {
  await apiRequest(`/abonnements/${encodeURIComponent(id)}`, { method: "DELETE" });
  invalidateTags(["abonnements", "stats", "dashboard"]);
}

export async function deleteSouscription(id: string): Promise<void> {
  await apiRequest(`/abonnements/souscriptions/${encodeURIComponent(id)}`, { method: "DELETE" });
  invalidateTags(["abonnements", "stats", "dashboard"]);
}

export async function updateSuperAdmin(id: string, input: { nomComplet?: string; email?: string; password?: string }): Promise<void> {
  await apiRequest(`/super-admins/${encodeURIComponent(id)}`, { method: "PUT", body: input });
  invalidateTags(["super-admins", "dashboard"]);
}

export async function deleteSuperAdmin(id: string): Promise<void> {
  await apiRequest(`/super-admins/${encodeURIComponent(id)}`, { method: "DELETE" });
  invalidateTags(["super-admins", "dashboard"]);
}
