import { apiRequest } from "./api";

export type AuditEntry = {
  id: string;
  idResidence: string | null;
  actorId: string;
  actorRole: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  details?: Record<string, unknown>;
  createdAt: string;
};

// Newest first. `before` pages back in time. A Super Admin may filter on one residence.
export async function getAudit(params: { idResidence?: string | null; before?: string; limit?: number } = {}): Promise<AuditEntry[]> {
  const q = new URLSearchParams();
  if (params.idResidence) q.set("idResidence", params.idResidence);
  if (params.before) q.set("before", params.before);
  q.set("limit", String(params.limit ?? 100));
  return (await apiRequest<{ entries: AuditEntry[] }>(`/audit?${q.toString()}`)).entries;
}
