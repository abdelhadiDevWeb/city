"use client";

import { History, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getAudit, type AuditEntry } from "@/lib/audit-api";
import { useI18n } from "@/lib/i18n";
import { ResidencePicker, useResidenceScope } from "../residence-picker";
import { DataTable, EmptyState, PageHeader, Pill, button, card, describeError, inputClass, type Column, type Tone } from "../ui";

const PAGE = 100;

// Readable family of an action ("charge.encaisser" -> Finances).
const FAMILY: Record<string, { label: string; tone: Tone }> = {
  charge: { label: "Finances", tone: "success" },
  charges: { label: "Finances", tone: "success" },
  paiement: { label: "Finances", tone: "success" },
  depense: { label: "Dépenses", tone: "warning" },
  facture: { label: "Dépenses", tone: "warning" },
  souscription: { label: "Abonnements", tone: "brand" },
  plan: { label: "Abonnements", tone: "brand" },
  admin: { label: "Comptes", tone: "dark" },
  resident: { label: "Résidents", tone: "neutral" },
  residence: { label: "Résidences", tone: "danger" },
  batiment: { label: "Bâtiments", tone: "danger" },
  post: { label: "Publications", tone: "warning" },
  comment: { label: "Publications", tone: "warning" },
  document: { label: "Documents", tone: "neutral" },
  config: { label: "Configuration", tone: "neutral" },
};

const ROLE: Record<string, string> = { super_admin: "Super Admin", admin: "Admin", sub_admin: "Sous-Admin", system: "Réglage automatique" };

export default function JournalPage() {
  const { tText } = useI18n();
  const scope = useResidenceScope();
  // A Super Admin can view the whole platform or one residence.
  const [allResidences, setAllResidences] = useState(true);
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState("");

  const residenceFilter = scope.isSuperAdmin && !allResidences ? scope.idResidence : null;

  useEffect(() => {
    let active = true;
    getAudit({ idResidence: residenceFilter, limit: PAGE })
      .then((list) => {
        if (!active) return;
        setEntries(list);
        setHasMore(list.length === PAGE);
        setError(null);
      })
      .catch((err) => active && setError(describeError(err).message));
    return () => {
      active = false;
    };
  }, [residenceFilter]);

  async function loadMore() {
    const last = entries?.at(-1);
    if (!last) return;
    setLoadingMore(true);
    try {
      const list = await getAudit({ idResidence: residenceFilter, before: last.createdAt, limit: PAGE });
      setEntries((prev) => [...(prev ?? []), ...list]);
      setHasMore(list.length === PAGE);
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setLoadingMore(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !entries) return entries ?? [];
    return entries.filter((e) => `${e.summary} ${e.actorName} ${e.action}`.toLowerCase().includes(q));
  }, [entries, query]);

  const columns: Column<AuditEntry>[] = [
    {
      header: "Date",
      cell: (e) => (
        <span className="whitespace-nowrap text-stone-500">
          {new Date(e.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
        </span>
      ),
    },
    {
      header: "Domaine",
      cell: (e) => {
        const f = FAMILY[e.action.split(".")[0] ?? ""] ?? { label: e.targetType, tone: "neutral" as Tone };
        return <Pill tone={f.tone}>{tText(f.label)}</Pill>;
      },
    },
    { header: "Action", cell: (e) => <span className="text-ink">{e.summary}</span> },
    {
      header: "Par",
      cell: (e) => (
        <span className="whitespace-nowrap">
          <span className="font-medium text-ink">{e.actorName}</span>
          <span className="block text-xs text-stone-500">{tText(ROLE[e.actorRole] ?? e.actorRole)}</span>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={History}
        title={tText("Journal d'activité")}
        subtitle={tText("Qui a fait quoi : encaissements, abonnements, comptes, suppressions. Conservé deux ans.")}
        actions={
          scope.isSuperAdmin ? (
            <>
              <label className="inline-flex items-center gap-2 text-sm text-stone-600">
                <input type="checkbox" checked={allResidences} onChange={(e) => setAllResidences(e.target.checked)} />
                {tText("Toute la plateforme")}
              </label>
              {!allResidences && <ResidencePicker scope={scope} />}
            </>
          ) : undefined
        }
      />

      <div className={`${card} p-4`}>
        <label className="relative block">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tText("Rechercher (action, personne, montant…)")} className={`${inputClass} ps-9`} />
        </label>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {entries === null && !error ? (
        <p className="text-sm text-stone-500">{tText("Chargement...")}</p>
      ) : filtered.length === 0 ? (
        <EmptyState icon={History} title={tText("Aucune activité")} description={tText("Les actions sensibles apparaîtront ici dès qu'elles seront effectuées.")} />
      ) : (
        <>
          <DataTable columns={columns} rows={filtered} rowKey={(e) => e.id} />
          {hasMore && !query && (
            <div className="flex justify-center">
              <button type="button" disabled={loadingMore} onClick={() => void loadMore()} className={button("secondary")}>
                {loadingMore ? tText("Chargement...") : tText("Afficher plus")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
