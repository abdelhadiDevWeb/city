"use client";

import { AlertTriangle, ChartColumn, FileSpreadsheet, Printer, Receipt, ScrollText, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { apiRequest, downloadFromApi } from "@/lib/api";
import { primaryRole } from "@/lib/roles";
import { useI18n } from "@/lib/i18n";
import { ResidencePicker, useResidenceScope } from "../residence-picker";
import { useSession } from "../session";
import { EmptyState, PageHeader, Pill, button, card, describeError, inputClass, useToast } from "../ui";

type RapportType = "synthese" | "paiements" | "impayes" | "depenses" | "residents" | "incidents";

type Rapport = {
  type: RapportType;
  titre: string;
  description: string;
  icon: LucideIcon;
  // Whether the from/to dates filter this report.
  periode: boolean;
  // Residence-level reports a sub-admin can't see in full.
  residenceOnly?: boolean;
};

const RAPPORTS: Rapport[] = [
  { type: "synthese", titre: "Synthèse financière", description: "Encaissé, impayé, taux de recouvrement, dépenses et solde de trésorerie. Idéal pour l'Assemblée Générale.", icon: ChartColumn, periode: false },
  { type: "paiements", titre: "Journal des encaissements", description: "Tous les paiements reçus : date, logement, montant, mode, référence et qui l'a encaissé.", icon: Wallet, periode: true },
  { type: "impayes", titre: "État des impayés", description: "Charges non réglées par logement, avec le détail des postes et la date d'émission.", icon: AlertTriangle, periode: false },
  { type: "depenses", titre: "Dépenses & factures", description: "Toutes les dépenses et factures fournisseurs avec leur statut de paiement.", icon: Receipt, periode: true, residenceOnly: true },
  { type: "residents", titre: "Registre des résidents", description: "Propriétaires, coordonnées, bâtiment, étage et appartement.", icon: Users, periode: false },
  { type: "incidents", titre: "Incidents & interventions", description: "Signalements, priorités, prestataires, statuts et coûts d'intervention.", icon: Wrench, periode: true },
];

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Opens a clean printable page; the browser's "Save as PDF" produces the PDF.
function openPrintable(titre: string, sousTitre: string, rows: Record<string, unknown>[]) {
  const win = window.open("", "_blank", "noopener=no,width=1000,height=800");
  if (!win) throw new Error("Autorisez les fenêtres pop-up pour imprimer le rapport.");
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const body = rows.length
    ? `<table><thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${cols.map((c) => `<td>${escapeHtml(String(r[c] ?? ""))}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`
    : "<p>Aucune donnée pour cette période.</p>";
  win.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(titre)}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#1c1917}h1{font-size:20px;margin:0}p.sub{color:#78716c;margin:4px 0 20px;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #e7e5e4;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f5f5f4}
tr:nth-child(even) td{background:#fafaf9}@media print{body{margin:12mm}}</style></head>
<body><h1>${escapeHtml(titre)}</h1><p class="sub">${escapeHtml(sousTitre)}</p>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  win.document.close();
}

export default function RapportsPage() {
  const { tText } = useI18n();
  const notify = useToast();
  const { account } = useSession();
  const isSubAdmin = primaryRole(account) === "sub_admin";
  const scope = useResidenceScope();
  const year = new Date().getFullYear();
  const [from, setFrom] = useState(`${year}-01-01`);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState<string | null>(null);

  function path(r: Rapport, format: "csv" | "json") {
    const params = new URLSearchParams();
    if (scope.idResidence) params.set("idResidence", scope.idResidence);
    if (r.periode && from) params.set("from", from);
    if (r.periode && to) params.set("to", to);
    if (format === "json") params.set("format", "json");
    return `/rapports/${r.type}?${params.toString()}`;
  }

  async function run(r: Rapport, format: "csv" | "print") {
    setBusy(`${r.type}:${format}`);
    try {
      if (format === "csv") {
        await downloadFromApi(path(r, "csv"), `rapport-${r.type}.csv`);
        notify(`${tText(r.titre)} : export Excel (CSV) téléchargé.`);
      } else {
        const { rows } = await apiRequest<{ rows: Record<string, unknown>[] }>(path(r, "json"));
        const residence = scope.residences.find((x) => x.id === scope.idResidence)?.nom;
        const periode = r.periode ? ` · du ${new Date(from).toLocaleDateString("fr-FR")} au ${new Date(to).toLocaleDateString("fr-FR")}` : "";
        openPrintable(tText(r.titre), `${residence ? `${residence} · ` : ""}Édité le ${new Date().toLocaleDateString("fr-FR")}${periode}`, rows);
      }
    } catch (err) {
      notify(describeError(err).message);
    } finally {
      setBusy(null);
    }
  }

  const rapports = RAPPORTS.filter((r) => !(isSubAdmin && r.residenceOnly));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ScrollText}
        title={tText("Rapports & Exports")}
        subtitle={tText("Exports générés à partir des données réelles de la résidence.")}
        actions={<ResidencePicker scope={scope} />}
      />

      <section className={`${card} flex flex-wrap items-end gap-4 p-4`}>
        <label className="text-sm font-medium text-ink">
          {tText("Du")}
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm font-medium text-ink">
          {tText("Au")}
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <p className="text-xs text-stone-500">{tText("La période s'applique aux encaissements, dépenses et incidents.")}</p>
        {isSubAdmin && <Pill>{tText("Limité à votre bâtiment")}</Pill>}
      </section>

      {scope.empty ? (
        <EmptyState icon={ScrollText} title={tText("Aucune résidence")} description={tText("Créez une résidence pour générer des rapports.")} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rapports.map((r) => (
            <article key={r.type} className={`${card} flex flex-col p-5`}>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-brand">
                <r.icon className="h-5 w-5" aria-hidden />
              </span>
              <h2 className="mt-3 text-base font-bold text-ink">{tText(r.titre)}</h2>
              <p className="mt-1 flex-1 text-sm text-stone-500">{tText(r.description)}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={!scope.ready || !!busy} onClick={() => void run(r, "csv")} className={button("secondary", "sm")}>
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />
                  {busy === `${r.type}:csv` ? tText("Export...") : "Excel (CSV)"}
                </button>
                <button type="button" disabled={!scope.ready || !!busy} onClick={() => void run(r, "print")} className={button("secondary", "sm")}>
                  <Printer className="h-3.5 w-3.5" aria-hidden />
                  {busy === `${r.type}:print` ? tText("Préparation...") : tText("Imprimer / PDF")}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
