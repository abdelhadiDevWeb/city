// "12 500 DZD" — used in audit summaries and exports.
export function formatMontant(value: unknown): string {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/ | /g, " ")} DZD`;
}

// `toJSON()` (models/fields.ts publicJson) replaces `_id` with `id` at runtime, which the
// mongoose types don't know about. Reads whichever is present.
export function idOf(doc: unknown): string {
  const o = doc as { id?: unknown; _id?: unknown };
  return String(o.id ?? o._id ?? "");
}
