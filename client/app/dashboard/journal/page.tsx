"use client";

import { History } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getAudit, type AuditEntry } from "@/lib/audit-api";
import { moisLabel } from "@/lib/finances-api";
import { useI18n, type Locale } from "@/lib/i18n";
import { ResidencePicker, useResidenceScope } from "../residence-picker";
import { DataTable, EmptyState, PageHeader, SearchInput, button, describeError, type Column } from "../ui";

const PAGE = 100;

// Readable family of an action ("charge.encaisser" -> Finances).
const FAMILY: Record<string, string> = {
  charge: "Finances",
  charges: "Finances",
  paiement: "Finances",
  depense: "Dépenses",
  facture: "Dépenses",
  souscription: "Abonnements",
  plan: "Abonnements",
  admin: "Comptes",
  resident: "Résidents",
  residence: "Résidences",
  batiment: "Bâtiments",
  post: "Publications",
  comment: "Publications",
  document: "Documents",
  config: "Configuration",
};

const ROLE: Record<string, string> = { super_admin: "Super Admin", admin: "Admin", sub_admin: "Sous-Admin", system: "Réglage automatique" };

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_ANNEE = new RegExp(`(${MOIS.join("|")}) (20\\d{2})`, "gi");

// The server writes the log in French; the sentence and its months are shown in the chosen language.
function phraseDuJournal(summary: string, locale: Locale, tText: (s: string) => string): string {
  if (locale === "fr") return summary;
  return tText(summary)
    .replace(MOIS_ANNEE, (_, mois: string, annee: string) => moisLabel(`${annee}-${String(MOIS.indexOf(mois.toLowerCase()) + 1).padStart(2, "0")}`, locale))
    .replace(/\(reste /g, `(${tText("reste")} `);
}

export default function JournalPage() {
  const { tText, locale } = useI18n();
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
    return entries.filter((e) => `${e.summary} ${phraseDuJournal(e.summary, locale, tText)} ${e.actorName} ${e.action}`.toLowerCase().includes(q));
  }, [entries, query, locale, tText]);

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
        const f = FAMILY[e.action.split(".")[0] ?? ""] ?? e.targetType;
        return <span className="text-stone-600">{tText(f)}</span>;
      },
    },
    { header: "Action", cell: (e) => <span className="text-ink">{phraseDuJournal(e.summary, locale, tText)}</span> },
    {
      header: "Par",
      cell: (e) => (
        <span className="whitespace-nowrap">
          <span className="font-medium text-ink">{e.actorRole === "system" ? tText(e.actorName) : e.actorName}</span>
          <span className="block text-xs text-stone-500">{tText(ROLE[e.actorRole] ?? e.actorRole)}</span>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={tText("Journal d'activité")}
        subtitle="Qui a fait quoi. Conservé deux ans."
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

      <SearchInput value={query} onChange={setQuery} placeholder="Action, personne, montant..." />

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
