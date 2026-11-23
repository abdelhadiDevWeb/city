import { apiRequest } from "./api";
import { invalidateTags } from "./cache";

export type MajoriteType = "Art. 24 (Majorité simple)" | "Art. 25 (Majorité absolue)" | "Art. 26 (Double majorité)";

export type AssembleeSession = {
  id: string;
  titre: string;
  type: "AGO" | "AGE";
  date: string;
  heure: string;
  lieu: string;
  quorumTantiemes: number;
  quorumTotal: number;
  presidentsSeance: string;
  scrutateurs: string;
  secretaire: string;
  statut: "Convoquée" | "En cours" | "Clôturée";
  ordreDuJour: string[];
};

export type Resolution = {
  id: string;
  sessionId: string;
  numero: number;
  titre: string;
  description: string;
  majoriteRequise: MajoriteType;
  pourTantiemes: number;
  contreTantiemes: number;
  abstentionTantiemes: number;
  pourVotes: number;
  contreVotes: number;
  abstentionVotes: number;
  totalVotants: number;
  cloturee: boolean;
  statut: "Approuvée" | "Rejetée" | "En cours";
};

export type AssembleesData = { sessions: AssembleeSession[]; resolutions: Resolution[] };

// `query` is the Super Admin's "?idResidence=…" (empty for residence staff).
export async function getAssemblees(query = ""): Promise<AssembleesData> {
  return apiRequest<AssembleesData>(`/assemblees${query}`);
}

export async function createAssemblee(
  input: Pick<AssembleeSession, "titre" | "type" | "date" | "heure" | "lieu"> & Partial<Pick<AssembleeSession, "quorumTotal" | "ordreDuJour">>,
  query = "",
): Promise<AssembleeSession> {
  const res = await apiRequest<{ session: AssembleeSession }>(`/assemblees${query}`, { method: "POST", body: input });
  invalidateTags(["dashboard"]);
  return res.session;
}

export async function updateAssemblee(id: string, input: Partial<Omit<AssembleeSession, "id">>, query = ""): Promise<AssembleeSession> {
  const res = await apiRequest<{ session: AssembleeSession }>(`/assemblees/${encodeURIComponent(id)}${query}`, { method: "PUT", body: input });
  return res.session;
}

export async function addResolution(
  sessionId: string,
  input: { titre: string; description?: string; majoriteRequise: MajoriteType },
  query = "",
): Promise<Resolution> {
  const res = await apiRequest<{ resolution: Resolution }>(`/assemblees/${encodeURIComponent(sessionId)}/resolutions${query}`, { method: "POST", body: input });
  return res.resolution;
}

// Records one flat's vote, weighted by its tantièmes.
export async function recordVote(
  sessionId: string,
  resolutionId: string,
  input: { choix: "pour" | "contre" | "abstention"; tantiemes: number; idAppartement?: string },
  query = "",
): Promise<Resolution> {
  const res = await apiRequest<{ resolution: Resolution }>(
    `/assemblees/${encodeURIComponent(sessionId)}/resolutions/${encodeURIComponent(resolutionId)}/votes${query}`,
    { method: "POST", body: input },
  );
  return res.resolution;
}

export async function closeResolution(sessionId: string, resolutionId: string, query = ""): Promise<Resolution> {
  const res = await apiRequest<{ resolution: Resolution }>(
    `/assemblees/${encodeURIComponent(sessionId)}/resolutions/${encodeURIComponent(resolutionId)}/cloture${query}`,
    { method: "POST" },
  );
  return res.resolution;
}
