// "12 500 DZD" — used in audit summaries and exports.
export function formatMontant(value: unknown): string {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/ | /g, " ")} DZD`;
}

// Sums of amounts with cents: 100.1 + 200.2 is 300.29999999999995 in floating point.
export const round2 = (n: number): number => Math.round(n * 100) / 100;

const plainText = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
// "Bâtiment A", "bat. A", "Bloc A" and "A" name the same building.
const batimentKey = (s: string): string => plainText(s).replace(/^(?:batiment|bat|bloc|block|building|immeuble|tour)[\s.:-]+(?=\S)/, "");

// A charge type whose scope names a building is billed there only; any other scope ("Tous les
// logements") is billed to every flat.
export function chargeAppliesTo(appliqueA: string, batiment: string, allBatiments: string[]): boolean {
  // The exact name wins, for a residence that has both "Bloc A" and "Tour A".
  for (const key of [plainText, batimentKey]) {
    if (allBatiments.some((nom) => key(nom) === key(appliqueA))) return key(batiment) === key(appliqueA);
  }
  return true;
}

// `toJSON()` (models/fields.ts publicJson) replaces `_id` with `id` at runtime, which the
// mongoose types don't know about. Reads whichever is present.
export function idOf(doc: unknown): string {
  const o = doc as { id?: unknown; _id?: unknown };
  return String(o.id ?? o._id ?? "");
}

// An unpaid invoice whose due date ("15/11/2026" or "2026-11-15") has passed is overdue,
// even if nobody changed its status by hand. The due day itself is still on time.
export function statutFacture(statut: string, echeance: string | undefined, now = new Date()): string {
  if (statut !== "À payer") return statut;
  const fr = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(echeance ?? "");
  const iso = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(echeance ?? "");
  const [y, m, d] = fr ? [fr[3], fr[2], fr[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!y) return statut;
  return new Date(Number(y), Number(m) - 1, Number(d) + 1) <= now ? "En retard" : statut;
}
