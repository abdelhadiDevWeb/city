"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  FileText,
  NotebookText,
  Phone,
  Plus,
  Printer,
  Receipt,
  Scale,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  createDepense,
  createPaiement,
  deleteCharge,
  deleteDepense,
  dettesParResident,
  reglerDettes,
  resteParMois,
  moisLabel,
  genererCharges,
  financeTotals, getFinances,
  payerFacture,
  updateCharge,
  updateDepense,
  type Depense,
  type DetteResident,
  type Facture,
  type FinancesData,
  type Impaye,
  type Paiement,
} from "@/lib/finances-api";
import { formatDZD } from "@/lib/format";
import { getMonEspace } from "@/lib/residences-api";
import { useSession } from "../session";
import { ModalActions, SelectField, formText, useSubmit } from "../forms";
import {
  ActionGroup,
  Avatar,
  ConfirmModal,
  DataTable,
  ExportPeriodToolbar,
  FacetFilter,
  Field,
  FormError,
  Modal,
  Mono,
  PageHeader,
  Pill,
  QuittanceModal,
  RelanceMiseEnDemeureModal,
  Tabs,
  button,
  card,
  describeError,
  downloadCsv,
  inPeriod,
  periodRange,
  NOTHING_TO_EXPORT,
  useToast,
  type Column,
  type TabItem,
  type Tone,
} from "../ui";
import { SkeletonFinancesPage } from "../skeletons";
import { useI18n } from "@/lib/i18n";

type TabId = "impayes" | "journal" | "depenses" | "factures" | "budget";

const FACTURE_TONE: Record<Facture["statut"], Tone> = { Payée: "success", "À payer": "warning", "En retard": "danger" };

function monthsTone(months: number): Tone {
  if (months >= 3) return "danger";
  if (months === 2) return "warning";
  return "neutral";
}

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

export default function FinancesPage() {
  const { t, tText, locale, isRTL, formatCurrency } = useI18n();
  const { account } = useSession();
  // A sub-admin sees their building's income but the whole residence's expenses: subtracting
  // one from the other means nothing, so no treasury is shown to them.
  const vueBatiment = account.type === "Admin" && account.role === "sub_admin";
  const notify = useToast();
  const [data, setData] = useState<FinancesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<TabId>("impayes");

  // The key of the resident who pays ("" to choose in the window), null when it is closed.
  const [payeur, setPayeur] = useState<string | null>(null);
  const [relancant, setRelancant] = useState<DetteResident | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [addingDepense, setAddingDepense] = useState(false);
  const [addingFacture, setAddingFacture] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [periode, setPeriode] = useState(() => new Date().toLocaleDateString("en-CA").slice(0, 7));
  const [editingCharge, setEditingCharge] = useState<Impaye | null>(null);
  const [editingDepense, setEditingDepense] = useState<Depense | null>(null);
  const [editingFacture, setEditingFacture] = useState<Facture | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: "charge" | "depense" | "facture"; id: string; nom: string; redevientDu?: boolean } | null>(null);

  const [startDate, setStartDate] = useState(() => periodRange("month").start);
  const [endDate, setEndDate] = useState(() => periodRange("month").end);
  const [quittancePaiement, setQuittancePaiement] = useState<Paiement | null>(null);
  const [residenceNom, setResidenceNom] = useState<string>();
  useEffect(() => {
    getMonEspace().then((e) => setResidenceNom(e.residence?.nom)).catch(() => {});
  }, []);

  const [queryImpayes, setQueryImpayes] = useState("");
  const [filterImpayes, setFilterImpayes] = useState<"all" | "critique" | "recent">("all");

  const [queryPaiements, setQueryPaiements] = useState("");
  const [filterPaiements, setFilterPaiements] = useState<"all" | "edahabia" | "especes">("all");

  const [filterFactures, setFilterFactures] = useState<"all" | "attente" | "payee">("all");

  useEffect(() => {
    let active = true;
    getFinances()
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(describeError(err).message);
      });
    return () => {
      active = false;
    };
  }, [version]);

  if (!data && !error) {
    return <SkeletonFinancesPage />;
  }

  const impayes = data?.impayes ?? [];
  const paiements = data?.paiements ?? [];
  const depenses = data?.depenses ?? [];
  const factures = data?.factures ?? [];

  const {
    encaisse: totalEncaisse,
    impaye: totalImpayes,
    appele: totalChargesAppelees,
    paye: totalPaye,
    resteAPayer,
    nombreAPayer,
    solde: soldeTresorerie,
    tauxRecouvrement,
  } = financeTotals({ impayes, paiements, depenses, factures });

  // One line per resident and flat, however many months they owe.
  const dettes = dettesParResident(impayes);
  const critiquesCount = dettes.filter((d) => d.mois.length >= 3).length;
  const needleImpayes = queryImpayes.trim().toLowerCase();
  const filteredDettes = dettes.filter((d) => {
    if (filterImpayes === "critique" && d.mois.length < 3) return false;
    if (filterImpayes === "recent" && d.mois.length >= 3) return false;
    if (!needleImpayes) return true;
    return [d.logement, d.resident, d.mois[0]!.telephone].some((v) => v.toLowerCase().includes(needleImpayes));
  });

  const edahabiaCount = paiements.filter((p) => p.mode === "Edahabia").length;
  const especesCount = paiements.filter((p) => p.mode !== "Edahabia").length;
  const needlePaiements = queryPaiements.trim().toLowerCase();
  const filteredPaiements = paiements.filter((p) => {
    if (filterPaiements === "edahabia" && p.mode !== "Edahabia") return false;
    if (filterPaiements === "especes" && p.mode === "Edahabia") return false;
    if (!needlePaiements) return true;
    return [p.logement, p.resident, p.reference, p.mode].some((v) => v.toLowerCase().includes(needlePaiements));
  });

  const facturesPayeesCount = factures.filter((f) => f.statut === "Payée").length;
  const filteredFactures = factures.filter((f) => {
    if (filterFactures === "attente" && f.statut === "Payée") return false;
    if (filterFactures === "payee" && f.statut !== "Payée") return false;
    return true;
  });

  const tabs: TabItem<TabId>[] = [
    { id: "impayes", label: t.finances?.tabs?.impayes || "Impayés & Recouvrement", icon: TriangleAlert, count: dettes.length },
    { id: "journal", label: t.finances?.tabs?.journal || "Journal des Paiements", icon: NotebookText, count: paiements.length },
    { id: "depenses", label: t.finances?.tabs?.depenses || "Dépenses Résidence", icon: ArrowDownRight, count: depenses.length },
    { id: "factures", label: t.finances?.tabs?.factures || "Factures Services & Sonelgaz", icon: FileText, count: factures.length },
    { id: "budget", label: "Bilan par catégorie", icon: Scale },
  ];

  async function handlePayerFacture(facture: Facture) {
    try {
      await payerFacture(facture.id);
      notify(`Facture de ${formatDZD(facture.montant)} pour ${facture.fournisseur} marquée comme payée.`);
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    }
  }

  async function handleGenererCharges() {
    setGenerating(true);
    try {
      const res = await genererCharges(periode);
      const parts = [`${res.generated} appel(s) de charges créé(s) pour ${res.libelle}`];
      if (res.dejaExistants) parts.push(`${res.dejaExistants} déjà existant(s), non dupliqué(s)`);
      if (res.sansProprietaire) parts.push(`${res.sansProprietaire} appartement(s) sans propriétaire ignoré(s)`);
      notify(`${parts.join(" · ")}.`);
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    } finally {
      setGenerating(false);
    }
  }

  // Real breakdown of the recorded expenses and invoices by category. Field names are kept for
  // the table below: budgetVote = committed, depenseReelle = paid, previsionnelN1 = overdue.
  const budgetPour = (garde: (date: string) => boolean) => Object.values(
    [
      ...depenses.map((d) => ({ date: d.date, categorie: d.categorie || "Divers", fournisseur: d.fournisseur, montant: d.montant, statut: d.statut })),
      ...factures.map((f) => ({ date: f.echeance, categorie: f.service || "Factures fournisseurs", fournisseur: f.fournisseur, montant: f.montant, statut: f.statut })),
    ].filter((op) => garde(op.date)).reduce<Record<string, { id: string; poste: string; categorie: string; budgetVote: number; depenseReelle: number; previsionnelN1: number; fournisseurs: Set<string> }>>(
      (acc, op) => {
        const row = (acc[op.categorie] ??= { id: op.categorie, poste: op.categorie, categorie: op.categorie, budgetVote: 0, depenseReelle: 0, previsionnelN1: 0, fournisseurs: new Set() });
        row.budgetVote += op.montant;
        if (op.statut === "Payée") row.depenseReelle += op.montant;
        if (op.statut === "En retard") row.previsionnelN1 += op.montant;
        row.fournisseurs.add(op.fournisseur);
        return acc;
      },
      {},
    ),
  )
    .map((r) => ({ ...r, justification: [...r.fournisseurs].slice(0, 4).join(", ") }))
    .sort((a, b) => b.budgetVote - a.budgetVote);
  const budgetItems = budgetPour(() => true);

  const totalBudgetVote = sum(budgetItems.map((b) => b.budgetVote));
  const totalDepenseReelleBudget = sum(budgetItems.map((b) => b.depenseReelle));
  const totalPrevisionnelN1 = sum(budgetItems.map((b) => b.previsionnelN1));
  const ecartGlobal = totalBudgetVote - totalDepenseReelleBudget;
  const tauxConsoGlobal = totalBudgetVote > 0 ? Math.round((totalDepenseReelleBudget / totalBudgetVote) * 100) : 0;

  function handleExportCsv() {
    if (tab === "journal") {
      const rows = filteredPaiements.filter((p) => inPeriod(p.date, startDate, endDate)).map((p) => ({
        Date: p.date,
        Résident: p.resident,
        Logement: p.logement,
        "Montant (DZD)": p.montant,
        Mode: p.mode,
        Référence: p.reference,
        "Encaissé par": p.encaissePar || "Syndic",
      }));
      notify(downloadCsv(rows, `journal-paiements-${startDate}_${endDate}.csv`) ? "Export CSV du journal des paiements généré." : NOTHING_TO_EXPORT);
    } else if (tab === "impayes") {
      const rows = filteredDettes.flatMap((d) => d.mois).map((r) => ({
        Logement: r.logement,
        Résident: r.resident,
        Téléphone: r.telephone,
        Mois: moisLabel(r.periode),
        "Mois impayés": r.moisImpayes,
        "Dernier règlement": r.dernierReglement,
        "Total dû (DZD)": r.totalDu,
      }));
      notify(downloadCsv(rows, `impayes-recouvrement-${new Date().toLocaleDateString("en-CA")}.csv`) ? "Export CSV des impayés généré." : NOTHING_TO_EXPORT);
    } else if (tab === "depenses") {
      const rows = depenses.filter((d) => inPeriod(d.date, startDate, endDate)).map((d) => ({
        Date: d.date,
        Fournisseur: d.fournisseur,
        Catégorie: d.categorie,
        Description: d.description,
        Statut: d.statut,
        "Montant (DZD)": d.montant,
      }));
      notify(downloadCsv(rows, `depenses-residence-${startDate}_${endDate}.csv`) ? "Export CSV des dépenses généré." : NOTHING_TO_EXPORT);
    } else if (tab === "budget") {
      const rows = budgetPour((date) => inPeriod(date, startDate, endDate)).map((b) => ({
        "Poste de charge": b.poste,
        Catégorie: b.categorie,
        "Engagé (DZD)": b.budgetVote,
        "Payé (DZD)": b.depenseReelle,
        "Reste à payer (DZD)": b.budgetVote - b.depenseReelle,
        "En retard (DZD)": b.previsionnelN1,
        Fournisseurs: b.justification,
      }));
      notify(downloadCsv(rows, `depenses-par-categorie-${startDate}_${endDate}.csv`) ? "Export CSV des dépenses par catégorie généré." : NOTHING_TO_EXPORT);
    } else {
      const rows = filteredFactures.filter((f) => inPeriod(f.echeance, startDate, endDate)).map((f) => ({
        Fournisseur: f.fournisseur,
        Service: f.service,
        Période: f.periode,
        Échéance: f.echeance,
        Statut: f.statut,
        "Montant (DZD)": f.montant,
      }));
      notify(downloadCsv(rows, `factures-services-${startDate}_${endDate}.csv`) ? "Export CSV des factures généré." : NOTHING_TO_EXPORT);
    }
  }

  const impayeColumns: Column<DetteResident>[] = [
    {
      header: "Logement & Bâtiment",
      cell: (d) => (
        <span className="flex items-center gap-2 font-bold text-ink">
          <span className="h-2 w-2 rounded-full bg-brand" aria-hidden />
          {tText(d.logement)}
        </span>
      ),
    },
    {
      header: "Résident",
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={d.resident} size="md" />
          <div>
            <span className="block font-semibold text-ink">{d.resident}</span>
            <span className="block text-xs text-stone-500">{d.mois[0]!.telephone}</span>
          </div>
        </div>
      ),
    },
    {
      header: "Mois impayés",
      cell: (d) => (
        <button
          type="button"
          aria-expanded={ouvert === d.key}
          aria-label={`${tText("Voir les mois")} - ${d.resident}`}
          onClick={() => setOuvert(ouvert === d.key ? null : d.key)}
          className="inline-flex items-center gap-1.5 rounded-lg py-1"
        >
          <Pill tone={monthsTone(d.mois.length)}>{d.mois.length} {tText("mois de retard")}</Pill>
          <ChevronDown className={`h-4 w-4 text-stone-500 transition ${ouvert === d.key ? "rotate-180" : ""}`} aria-hidden />
        </button>
      ),
    },
    { header: "Total dû", cell: (d) => <Mono strong className="font-bold text-red-600">{formatDZD(d.total)}</Mono> },
    {
      header: "Action rapide",
      align: "right",
      cell: (d) => (
        <span className="inline-flex items-center gap-2">
          <button type="button" onClick={() => setPayeur(d.key)} className={button("primary", "sm")}>
            {tText("Encaisser")}
          </button>
          <button
            type="button"
            onClick={() => setRelancant(d)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            title={tText("Relancer & Mise en demeure officielle")}
          >
            <ShieldAlert className="h-3.5 w-3.5 text-amber-700" aria-hidden />
            {tText("Relancer")}
          </button>
          <a href={`tel:${d.mois[0]!.telephone}`} className={button("secondary", "sm")} title={`${tText("Appeler")} ${d.resident}`}>
            <Phone className="h-3.5 w-3.5" aria-hidden />
            {tText("Appeler")}
          </a>
        </span>
      ),
    },
  ];

  const moisImpayes = (d: DetteResident) => (
    <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white px-4 text-sm">
      {d.mois.map((m) => (
        <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
          <span className="font-medium text-ink">
            {m.periode ? moisLabel(m.periode, locale) : tText("Dette")}
            {!!m.dejaPaye && <span className="block text-xs font-normal text-stone-500">{tText("Déjà payé")} {formatDZD(m.dejaPaye)}</span>}
          </span>
          <span className="flex items-center gap-3">
            <Mono strong>{formatDZD(m.totalDu)}</Mono>
            <ActionGroup
              editLabel={tText("Modifier la créance")}
              deleteLabel={tText("Supprimer la créance")}
              onEdit={() => setEditingCharge(m)}
              onDelete={() => setConfirmDelete({ kind: "charge", id: m.id, nom: `Charge ${m.logement}` })}
            />
          </span>
        </li>
      ))}
    </ul>
  );

  const paiementColumns: Column<Paiement>[] = [
    { header: "Date", cell: (p) => <span className="text-stone-500">{p.date}</span> },
    {
      header: "Logement",
      cell: (p) => (
        <div>
          <span className="block font-bold text-ink">{tText(p.logement)}</span>
          {p.periode && (
            <span className="block text-xs text-stone-500">
              {moisLabel(p.periode, locale)}
              {p.acompte && ` (${tText("acompte")})`}
            </span>
          )}
        </div>
      ),
    },
    {
      header: "Résident",
      cell: (p) => (
        <div className="flex items-center gap-2">
          <Avatar name={p.resident} size="md" />
          <div>
            <span className="block font-medium text-ink">{p.resident}</span>
            <span className="block text-[10px] text-stone-400">{tText("Encaissé par :")}{" "}{p.encaissePar || "Syndic"}</span>
          </div>
        </div>
      ),
    },
    { header: "Mode", cell: (p) => <Pill tone={p.mode === "Edahabia" ? "brand" : "neutral"}>{p.mode}</Pill> },
    { header: "Référence", cell: (p) => <Mono>{p.reference}</Mono> },
    { header: "Montant", align: "right", cell: (p) => <Mono strong className="text-emerald-700 font-bold">+{formatDZD(p.montant)}</Mono> },
    {
      header: "Actions",
      align: "right",
      cell: (p) => (
        <span className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => setQuittancePaiement(p)}
            className={button("secondary", "sm")}
            title={tText("Générer la quittance officielle")}
          >
            <Receipt className="h-3.5 w-3.5 text-stone-500" aria-hidden />
            {tText("Quittance")}
          </button>
          <ActionGroup
            deleteLabel="Supprimer paiement"
            onDelete={() => setConfirmDelete({ kind: "charge", id: p.id, nom: `Paiement ${p.resident} (${p.logement})`, redevientDu: p.acompte || !!p.periode })}
          />
        </span>
      ),
    },
  ];

  const depenseColumns: Column<Depense>[] = [
    { header: "Date", cell: (d) => <span className="text-stone-500">{d.date}</span> },
    { header: "Catégorie", cell: (d) => <Pill>{d.categorie}</Pill> },
    { header: "Fournisseur", cell: (d) => <span className="font-semibold text-ink">{d.fournisseur}</span> },
    { header: "Description", cell: (d) => d.description },
    { header: "Statut", cell: (d) => <Pill tone={d.statut === "Payée" ? "success" : "warning"}>{d.statut}</Pill> },
    { header: "Montant", align: "right", cell: (d) => <Mono strong>{formatDZD(d.montant)}</Mono> },
    {
      header: "Actions",
      align: "right",
      cell: (d) => (
        <ActionGroup
          editLabel="Modifier dépense"
          deleteLabel="Supprimer dépense"
          onEdit={() => setEditingDepense(d)}
          onDelete={() => setConfirmDelete({ kind: "depense", id: d.id, nom: d.description || d.categorie })}
        />
      ),
    },
  ];

  const factureColumns: Column<Facture>[] = [
    {
      header: "Fournisseur",
      cell: (f) => (
        <span>
          <span className="block font-semibold text-ink">{f.fournisseur}</span>
          <span className="block text-xs text-stone-500">{f.service}</span>
        </span>
      ),
    },
    { header: "Période", cell: (f) => f.periode },
    { header: "Échéance", cell: (f) => <span className="text-stone-500">{f.echeance}</span> },
    { header: "Statut", cell: (f) => <Pill tone={FACTURE_TONE[f.statut]}>{f.statut}</Pill> },
    { header: "Montant", cell: (f) => <Mono strong>{formatDZD(f.montant)}</Mono> },
    {
      header: "Action",
      align: "right",
      cell: (f) => (
        <span className="inline-flex items-center gap-2">
          {f.statut === "Payée" ? (
            <span className="text-xs font-semibold text-emerald-600">{tText("Acquittée")}</span>
          ) : (
            <button type="button" onClick={() => void handlePayerFacture(f)} className={button("primary", "sm")}>
              {tText("Payer")}
            </button>
          )}
          <ActionGroup
            editLabel="Modifier facture"
            deleteLabel="Supprimer facture"
            onEdit={() => setEditingFacture(f)}
            onDelete={() => setConfirmDelete({ kind: "facture", id: f.id, nom: `Facture ${f.fournisseur}` })}
          />
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Wallet}
        title={t.finances?.title || "Gestion Financière & Recouvrement"}
        subtitle={t.finances?.subtitle || "Suivi des charges communes, encaissements Edahabia/CCP, impayés et dépenses de la résidence"}
        actions={
          <>
            {tab === "depenses" ? (
              <button type="button" onClick={() => setAddingDepense(true)} className={button("primary")}>
                <Plus className="h-4 w-4" aria-hidden />
                {tText("Nouvelle Dépense")}
              </button>
            ) : tab === "factures" ? (
              <button type="button" onClick={() => setAddingFacture(true)} className={button("primary")}>
                <Plus className="h-4 w-4" aria-hidden />
                {tText("Nouvelle Facture")}
              </button>
            ) : (
              <>
                <input
                  type="month"
                  value={periode}
                  onChange={(e) => setPeriode(e.target.value)}
                  aria-label={tText("Mois de l'appel de charges")}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-ink shadow-sm"
                />
                <button
                  type="button"
                  disabled={generating || !periode}
                  onClick={() => void handleGenererCharges()}
                  className={button("secondary")}
                >
                  <CalendarDays className="h-4 w-4" aria-hidden />
                  {generating ? (t.common?.loading || "Génération en cours...") : (t.finances?.genererCharges || "Générer les Appels de Charges")}
                </button>
                <button type="button" onClick={() => setPayeur("")} className={button("primary")}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finances?.encaisserPaiement || tText("Enregistrer Paiement")}
                </button>
              </>
            )}
          </>
        }
      />

      {error && <FormError error={{ message: error, details: [] }} />}

      {!data && !error ? (
        <div className={`${card} flex items-center justify-center p-16`}>
          <span aria-label="Chargement" className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-brand" />
        </div>
      ) : (
        <>
          {/* Executive Financial Health Strip */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText(vueBatiment ? "Encaissé dans le bâtiment" : "Trésorerie Disponible")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Wallet className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{formatCurrency(vueBatiment ? totalEncaisse : soldeTresorerie)}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-500 border-t border-stone-100 pt-2">
                <span>{tText("Encaissé :")} {formatCurrency(totalEncaisse)}</span>
                <span hidden={vueBatiment} className={`font-semibold ${soldeTresorerie < 0 ? "text-red-600" : "text-emerald-600"}`}>{tText(soldeTresorerie < 0 ? "Solde négatif" : "Solde actif")}</span>
              </div>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Taux de Recouvrement")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-brand">
                  <Receipt className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{tText(tauxRecouvrement === null ? "—" : `${tauxRecouvrement}%`)}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-500 border-t border-stone-100 pt-2">
                <span>{tText("Appels :")} {formatCurrency(totalChargesAppelees)}</span>
                {tauxRecouvrement !== null && (
                  <span className={tauxRecouvrement >= 80 ? "text-emerald-600 font-semibold" : "text-amber-600 font-semibold"}>
                    {tauxRecouvrement >= 80 ? tText("Bon niveau") : tText("À surveiller")}
                  </span>
                )}
              </div>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Total Créances & Impayés")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-50 text-red-600">
                  <TriangleAlert className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-red-700">{formatCurrency(totalImpayes)}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-500 border-t border-stone-100 pt-2">
                <span>{dettes.length} {tText("résident(s) concerné(s)")}</span>
                <span className="font-semibold text-red-600">{critiquesCount} {tText("critiques")}</span>
              </div>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Dépenses payées")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-100 text-stone-700">
                  <FileText className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{formatCurrency(totalPaye)}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-500 border-t border-stone-100 pt-2">
                <span>{nombreAPayer} {tText("à payer")}</span>
                <span className="font-mono text-stone-700">{formatCurrency(resteAPayer)}</span>
              </div>
            </div>
          </div>

          <ExportPeriodToolbar
            startDate={startDate}
            endDate={endDate}
            onPeriodChange={(start, end) => {
              setStartDate(start);
              setEndDate(end);
            }}
            onExportCsv={handleExportCsv}
            onPrint={() => window.print()}
            title="Période comptable"
          />

          <Tabs tabs={tabs} active={tab} onChange={setTab} />

          {tab === "impayes" && (
            <div className="space-y-4">
              <DataTable
                columns={impayeColumns}
                rows={filteredDettes}
                rowKey={(d) => d.key}
                details={(d) => (ouvert === d.key ? moisImpayes(d) : null)}
                toolbar={
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <FacetFilter
                      value={filterImpayes}
                      onChange={setFilterImpayes}
                      options={[
                        { id: "all", label: "Tous les impayés", count: dettes.length },
                        { id: "critique", label: "Critique (3+ mois)", count: critiquesCount },
                        { id: "recent", label: "Récent (1-2 mois)", count: dettes.length - critiquesCount },
                      ]}
                    />
                    <div className="relative min-w-[240px]">
                      <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
                      <input
                        type="text"
                        value={queryImpayes}
                        onChange={(e) => setQueryImpayes(e.target.value)}
                        placeholder={tText("Rechercher...")}
                        className="w-full rounded-xl border border-stone-200 bg-white py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-brand"
                      />
                    </div>
                  </div>
                }
                empty={tText("Aucun impayé : tous les logements sont à jour de leurs cotisations.")}
              />
            </div>
          )}

          {tab === "journal" && (
            <div className="space-y-4">
              <DataTable
                columns={paiementColumns}
                rows={filteredPaiements}
                rowKey={(p) => p.id}
                toolbar={
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <FacetFilter
                      value={filterPaiements}
                      onChange={setFilterPaiements}
                      options={[
                        { id: "all", label: "Tous les paiements", count: paiements.length },
                        { id: "edahabia", label: "Edahabia / CIB", count: edahabiaCount },
                        { id: "especes", label: "Espèces / CCP / Chèque", count: especesCount },
                      ]}
                    />
                    <div className="relative min-w-[240px]">
                      <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
                      <input
                        type="text"
                        value={queryPaiements}
                        onChange={(e) => setQueryPaiements(e.target.value)}
                        placeholder={tText("Rechercher...")}
                        className="w-full rounded-xl border border-stone-200 bg-white py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-brand"
                      />
                    </div>
                  </div>
                }
                empty="Aucun paiement ne correspond aux critères de recherche."
              />
            </div>
          )}

          {tab === "depenses" && (
            <div className="space-y-4">
              <SummaryStrip label="Total dépenses" value={formatDZD(sum(depenses.map((d) => d.montant)))} hint={`${depenses.filter((d) => d.statut !== "Payée").length} dépense(s) en attente de règlement`} />
              <DataTable columns={depenseColumns} rows={depenses} rowKey={(d) => d.id} empty="Aucune dépense enregistrée." />
            </div>
          )}

          {tab === "factures" && (
            <DataTable
              columns={factureColumns}
              rows={filteredFactures}
              rowKey={(f) => f.id}
              toolbar={
                <FacetFilter
                  value={filterFactures}
                  onChange={setFilterFactures}
                  options={[
                    { id: "all", label: "Toutes les factures", count: factures.length },
                    { id: "attente", label: "À payer", count: factures.filter((f) => f.statut !== "Payée").length },
                    { id: "payee", label: "Payées", count: factures.filter((f) => f.statut === "Payée").length },
                  ]}
                />
              }
              empty={tText("Aucune facture enregistrée.")}
            />
          )}

          {tab === "budget" && (
            <div className="space-y-6">
              {/* Executive Budget KPIs */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className={`${card} p-5`}>
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                    <span>{tText("Total engagé")}</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-100 text-stone-700">
                      <Scale className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{formatDZD(totalBudgetVote)}</p>
                  <p className="mt-1 text-xs text-stone-500">{tText("Dépenses et factures enregistrées")}</p>
                </div>

                <div className={`${card} p-5`}>
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                    <span>{tText("Payé")}</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-brand">
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{formatDZD(totalDepenseReelleBudget)}</p>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="text-stone-500">{tText("Consommation")}</span>
                    <span className="font-semibold text-brand">{tauxConsoGlobal}%</span>
                  </div>
                </div>

                <div className={`${card} p-5`}>
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                    <span>{tText("Reste à payer")}</span>
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${ecartGlobal >= 0 ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"}`}>
                      {ecartGlobal >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                  <p className={`mt-2 font-mono text-2xl font-bold tracking-tight ${ecartGlobal >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                    {formatDZD(ecartGlobal)}
                  </p>
                  <p className="mt-1 text-xs text-stone-500 font-semibold">
                    {tText("Montant restant à régler aux fournisseurs")}
                  </p>
                </div>

                <div className={`${card} p-5`}>
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                    <span>{tText("En retard")}</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <CalendarDays className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{formatDZD(totalPrevisionnelN1)}</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {tText("Montants dont l'échéance est dépassée")}
                  </p>
                </div>
              </div>

              {/* Budget Table */}
              <div className={`${card} overflow-hidden`}>
                <div className="flex flex-col gap-2 border-b border-stone-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-ink">{tText("Dépenses par catégorie : engagé, payé, en retard")}</h2>
                    <p className="text-xs text-stone-500">{tText("Calculé à partir des dépenses et factures enregistrées")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className={button("secondary", "sm")}
                  >
                    <Printer className="h-3.5 w-3.5 text-stone-600" aria-hidden />
                    {tText("Imprimer le Tableau Budgétaire")}
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-stone-200 bg-stone-50 text-stone-600">
                      <tr>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider">{tText("Catégorie")}</th>
                        <th className="px-4 py-3 text-end font-bold uppercase tracking-wider">{tText("Engagé")}</th>
                        <th className="px-4 py-3 text-end font-bold uppercase tracking-wider">{tText("Payé")}</th>
                        <th className="px-4 py-3 text-center font-bold uppercase tracking-wider">{tText("Payé (%)")}</th>
                        <th className="px-4 py-3 text-end font-bold uppercase tracking-wider">{tText("Reste (DZD)")}</th>
                        <th className="px-4 py-3 text-end font-bold uppercase tracking-wider">{tText("En retard")}</th>
                        <th className="px-4 py-3 font-bold uppercase tracking-wider">{tText("Fournisseurs")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {budgetItems.map((b) => {
                        const variance = b.budgetVote - b.depenseReelle;
                        const pct = b.budgetVote > 0 ? Math.round((b.depenseReelle / b.budgetVote) * 100) : 0;
                        return (
                          <tr key={b.id} className="hover:bg-stone-50/70 transition">
                            <td className="px-4 py-3"><Pill>{b.categorie}</Pill></td>
                            <td className="px-4 py-3 text-end font-mono font-medium">{formatDZD(b.budgetVote)}</td>
                            <td className="px-4 py-3 text-end font-mono font-medium">{formatDZD(b.depenseReelle)}</td>
                            <td className="px-4 py-3 text-center">
                              <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                                pct > 100 ? "bg-red-100 text-red-800" : pct > 85 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                              }`}>
                                {pct}%
                              </span>
                            </td>
                            <td className={`px-4 py-3 text-end font-mono font-bold ${variance >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                              {formatDZD(variance)}
                            </td>
                            <td className="px-4 py-3 text-end font-mono font-bold text-ink">{formatDZD(b.previsionnelN1)}</td>
                            <td className="px-4 py-3 text-stone-500 max-w-xs">{b.justification}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="border-t-2 border-stone-200 bg-stone-100/70 font-bold text-ink">
                      <tr>
                        <td className="px-4 py-3 font-extrabold uppercase">{tText("Total")}</td>
                        <td className="px-4 py-3 text-end font-mono text-sm">{formatDZD(totalBudgetVote)}</td>
                        <td className="px-4 py-3 text-end font-mono text-sm">{formatDZD(totalDepenseReelleBudget)}</td>
                        <td className="px-4 py-3 text-center text-sm font-extrabold">{tauxConsoGlobal}%</td>
                        <td className={`px-4 py-3 text-end font-mono text-sm ${ecartGlobal >= 0 ? "text-emerald-800" : "text-red-800"}`}>
                          {formatDZD(ecartGlobal)}
                        </td>
                        <td className="px-4 py-3 text-end font-mono text-sm text-brand">{formatDZD(totalPrevisionnelN1)}</td>
                        <td className="px-4 py-3" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Printable Bilan Officiel */}
              <div id="bilan-officiel" className={`${card} space-y-6 p-6`}>
                <div className="flex flex-col gap-3 border-b border-stone-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white font-black text-sm">C</span>
                      <span className="text-base font-extrabold tracking-tight text-ink">CITY SYNDIC</span>
                      <span className="rounded-md border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-600">
                        {tText("Document Officiel")}
                      </span>
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-ink">
                      {tText("Bilan Financier & Compte de Gestion de l'Exercice")}
                    </h3>
                    <p className="text-xs text-stone-500">
                      {tText("Rapport certifié des comptes de la résidence")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className={button("primary")}
                    >
                      <Printer className="h-4 w-4" aria-hidden />
                      {tText("Imprimer le Bilan Officiel")}
                    </button>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  {/* Recettes de l'exercice */}
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/50 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                      1. {tText("Produits de l'Exercice (Recettes)")}
                    </h4>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Cotisations ordinaires encaissées")}</span>
                        <span className="font-mono font-bold text-ink">{formatDZD(totalEncaisse)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Créances à recouvrer (Impayés)")}</span>
                        <span className="font-mono font-semibold text-amber-700">{formatDZD(totalImpayes)}</span>
                      </div>
                      <div className="flex justify-between pt-2 font-bold text-sm text-emerald-900 border-t border-stone-300">
                        <span>{tText("Total Produits d'Appels")}</span>
                        <span className="font-mono">{formatDZD(totalEncaisse + totalImpayes)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Charges de l'exercice */}
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/50 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-red-800 flex items-center gap-1.5">
                      <ArrowDownRight className="h-4 w-4 text-red-600" />
                      2. {tText("Charges Réelles Acquittées (Dépenses)")}
                    </h4>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Dépenses et factures payées")}</span>
                        <span className="font-mono font-bold text-ink">{formatDZD(totalPaye)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Dépenses et factures restant à payer")}</span>
                        <span className="font-mono font-semibold text-stone-700">{formatDZD(resteAPayer)}</span>
                      </div>
                      <div className="flex justify-between pt-2 font-bold text-sm text-red-900 border-t border-stone-300">
                        <span>{tText("Total Dépenses Engagées")}</span>
                        <span className="font-mono">{formatDZD(totalPaye + resteAPayer)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Synthesis & Signatures */}
                <div hidden={vueBatiment} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-bold text-emerald-900 text-sm">
                        {tText("Résultat Comptable Net de l'Exercice :")} {formatDZD(soldeTresorerie)}
                      </p>
                      <p className="text-emerald-700 text-xs">
                        {soldeTresorerie >= 0
                          ? tText("Trésorerie positive à reporter à nouveau ou à affecter au fonds travaux.")
                          : tText("Déficit d'exploitation nécessitant un appel exceptionnel de régularisation.")}
                      </p>
                    </div>
                    <div className="text-end">
                      <span className="font-mono text-xs font-bold text-stone-500">{tText("Taux de Recouvrement Effectif :")} </span>
                      <span className="font-mono text-sm font-black text-emerald-800">{tText(tauxRecouvrement === null ? "—" : `${tauxRecouvrement}%`)}</span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 sm:grid-cols-2 border-t border-stone-200 pt-6 text-xs text-stone-600">
                  <div>
                    <p className="font-bold text-ink">{tText("Pour le Syndic de Copropriété")}</p>
                    <p className="text-[11px] text-stone-400">{tText("Certifié sincère et conforme aux registres de la résidence")}</p>
                    <div className="mt-2 h-16 w-40 rounded border border-dashed border-stone-300 flex items-center justify-center text-[10px] text-stone-400 italic">
                      {tText("Signature & Cachet Syndic")}
                    </div>
                  </div>
                  <div className="sm:text-end">
                    <p className="font-bold text-ink">{tText("Pour le Conseil Syndical")}</p>
                    <p className="text-[11px] text-stone-400">{tText("Visa d'approbation des comptes")}</p>
                    <div className="mt-2 sm:ml-auto h-16 w-40 rounded border border-dashed border-stone-300 flex items-center justify-center text-[10px] text-stone-400 italic">
                      {tText("Signature Président Conseil")}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {payeur !== null && (
        <NouveauPaiementModal
          dettes={dettes}
          payeur={payeur}
          onClose={() => setPayeur(null)}
          onCreated={(message) => {
            setPayeur(null);
            setVersion((v) => v + 1);
            notify(message);
          }}
        />
      )}

      {addingDepense && (
        <NouvelleDepenseModal
          onClose={() => setAddingDepense(false)}
          onCreated={() => {
            setAddingDepense(false);
            setVersion((v) => v + 1);
            notify("Dépense enregistrée avec succès.");
          }}
        />
      )}

      {addingFacture && (
        <NouvelleFactureModal
          onClose={() => setAddingFacture(false)}
          onCreated={() => {
            setAddingFacture(false);
            setVersion((v) => v + 1);
            notify("Facture enregistrée avec succès.");
          }}
        />
      )}

      {editingCharge && (
        <EditChargeModal
          charge={editingCharge}
          onClose={() => setEditingCharge(null)}
          onUpdated={() => {
            setEditingCharge(null);
            setVersion((v) => v + 1);
            notify("Charge mise à jour avec succès.");
          }}
        />
      )}

      {editingDepense && (
        <EditDepenseModal
          depense={editingDepense}
          onClose={() => setEditingDepense(null)}
          onUpdated={() => {
            setEditingDepense(null);
            setVersion((v) => v + 1);
            notify("Dépense mise à jour avec succès.");
          }}
        />
      )}

      {editingFacture && (
        <EditFactureModal
          facture={editingFacture}
          onClose={() => setEditingFacture(null)}
          onUpdated={() => {
            setEditingFacture(null);
            setVersion((v) => v + 1);
            notify("Facture mise à jour avec succès.");
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          isOpen={true}
          title={`${tText("Supprimer")} ${confirmDelete.nom.startsWith("Paiement") ? tText("le paiement") : confirmDelete.kind === "charge" ? tText("la créance") : confirmDelete.kind === "depense" ? tText("la dépense") : tText("la facture")}`}
          message={`${tText("Êtes-vous sûr de vouloir supprimer")} « ${confirmDelete.nom} » ? ${confirmDelete.redevientDu ? `${tText("Le résident devra de nouveau cette somme.")} ` : ""}${tText("Cette action est irréversible.")}`}
          confirmLabel="Supprimer définitivement"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            try {
              if (confirmDelete.kind === "charge") {
                await deleteCharge(confirmDelete.id, confirmDelete.nom.startsWith("Paiement") ? "paye" : "impaye");
                notify(confirmDelete.nom.startsWith("Paiement") ? "Paiement supprimé." : "Créance supprimée.");
              } else {
                await deleteDepense(confirmDelete.id);
                notify("Dépense/Facture supprimée.");
              }
              setConfirmDelete(null);
              setVersion((v) => v + 1);
            } catch (err) {
              notify(describeError(err).message);
            }
          }}
        />
      )}

      {quittancePaiement && (
        <QuittanceModal
          paiement={quittancePaiement}
          residenceNom={residenceNom}
          onClose={() => setQuittancePaiement(null)}
        />
      )}

      {relancant && (
        <RelanceMiseEnDemeureModal
          impaye={{
            logement: relancant.logement,
            resident: relancant.resident,
            telephone: relancant.mois[0]!.telephone,
            totalDu: relancant.total,
            moisImpayes: relancant.mois.length,
          }}
          residenceNom={residenceNom}
          onClose={() => setRelancant(null)}
        />
      )}
    </div>
  );
}

function SummaryStrip({ label, value, hint }: { label: string; value: string; hint: string }) {
  const { tText } = useI18n();
  return (
    <div className={`${card} flex flex-wrap items-center justify-between gap-3 px-5 py-4`}>
      <p className="text-xs text-stone-500">{tText(hint)}</p>
      <p className="text-end">
        <span className="block text-[10px] font-bold uppercase tracking-wide text-stone-500">{tText(label)}</span>
        <span className="font-mono text-lg font-bold text-ink">{value}</span>
      </p>
    </div>
  );
}

const AUTRE_PAIEMENT = "autre";

function NouveauPaiementModal({
  dettes,
  payeur,
  onClose,
  onCreated,
}: {
  dettes: DetteResident[];
  payeur: string;
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const { tText, locale } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [mode, setMode] = useState("Espèces");
  const [choix, setChoix] = useState(dettes.length > 0 ? payeur : AUTRE_PAIEMENT);
  const [montant, setMontant] = useState(() => String(dettes.find((d) => d.key === payeur)?.total ?? ""));
  const dette = dettes.find((d) => d.key === choix);
  const restes = dette ? resteParMois(dette.mois, Math.max(0, Number(montant) || 0)) : [];

  function choisir(key: string) {
    setChoix(key);
    const choisie = dettes.find((d) => d.key === key);
    setMontant(choisie ? String(choisie.total) : "");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const commun = { montant: Number(montant), modePaiement: mode, reference: formText(form, "reference") };
    void run(async () => {
      if (dette) {
        const r = await reglerDettes({ ...commun, idCharges: dette.mois.map((m) => m.id) });
        onCreated(
          r.resteDu > 0
            ? `Paiement de ${formatDZD(r.montant)} enregistré. Il reste ${formatDZD(r.resteDu)} à payer.`
            : `Paiement de ${formatDZD(r.montant)} enregistré pour ${r.logement}.`,
        );
        return;
      }
      await createPaiement({
        ...commun,
        logement: formText(form, "logement"),
        resident: formText(form, "resident"),
        telephone: formText(form, "telephone"),
      });
      onCreated("Paiement enregistré avec succès.");
    });
  }

  return (
    <Modal title="Enregistrer un paiement" description="Enregistrement d'un règlement de charges" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {dettes.length > 0 && (
          <SelectField label="Qui paie ?" value={choix} onChange={(e) => choisir(e.target.value)} required autoFocus>
            <option value="" disabled>
              Choisir un résident
            </option>
            {dettes.map((d) => (
              <option key={d.key} value={d.key}>
                {d.logement} - {d.resident} ({formatDZD(d.total)})
              </option>
            ))}
            <option value={AUTRE_PAIEMENT}>Autre paiement, sans dette</option>
          </SelectField>
        )}

        {choix === AUTRE_PAIEMENT && (
          <>
            {dettes.length > 0 && <p className="text-xs text-stone-500">{tText("Ce paiement ne réduira la dette d'aucun résident.")}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Logement" name="logement" required placeholder="Logement A12" />
              <Field label="Résident" name="resident" required placeholder="Nom du résident" />
            </div>
            <Field label="Téléphone" name="telephone" required placeholder="0555123456" />
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Montant (DZD)"
            name="montant"
            type="number"
            step={0.01}
            required
            min={dette ? 0.01 : 100}
            max={dette?.total}
            value={montant}
            onChange={(e) => setMontant(e.target.value)}
            placeholder="Ex: 3500"
          />
          <SelectField label="Mode de paiement" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="Espèces">Espèces</option>
            <option value="Edahabia">Carte Edahabia</option>
            <option value="CIB">Carte CIB</option>
            <option value="Virement CCP">Virement CCP</option>
            <option value="Chèque">Chèque</option>
          </SelectField>
        </div>

        {dette && (
          <div>
            <p className="text-xs text-stone-500">{tText("Le mois le plus ancien est payé en premier.")}</p>
            <ul className="mt-2 max-h-48 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 px-4 text-sm">
              {dette.mois.map((m, i) => {
                const reste = restes[i]!;
                return (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="font-medium text-ink">
                      {m.periode ? moisLabel(m.periode, locale) : tText("Dette")} <span className="text-stone-500">({formatDZD(m.totalDu)})</span>
                    </span>
                    <Pill tone={reste === 0 ? "success" : reste < m.totalDu ? "warning" : "neutral"}>
                      {reste === 0 ? tText("Payé") : reste < m.totalDu ? `${tText("Reste")} ${formatDZD(reste)}` : tText("Non payé")}
                    </Pill>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <Field label="Référence reçu / chèque" name="reference" placeholder="Optionnel" />
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer le paiement" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditChargeModal({
  charge,
  onClose,
  onUpdated,
}: {
  charge: Impaye;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [montant, setMontant] = useState(charge.totalDu);
  const [statut, setStatut] = useState<"Payée" | "À payer" | "En retard">("À payer");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await updateCharge(charge.id, { montant: Number(montant), statut });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier la créance" description={`${charge.logement} · ${charge.resident}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Montant total dû (DZD)" type="number" step={0.01} value={montant} onChange={(e) => setMontant(Number(e.target.value))} required min={0} />
        <SelectField label="Statut de la créance" value={statut} onChange={(e) => setStatut(e.target.value as any)}>
          <option value="À payer">À payer</option>
          <option value="En retard">En retard</option>
          <option value="Payée">Payée</option>
        </SelectField>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditDepenseModal({
  depense,
  onClose,
  onUpdated,
}: {
  depense: Depense;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [categorie, setCategorie] = useState(depense.categorie);
  const [fournisseur, setFournisseur] = useState(depense.fournisseur);
  const [description, setDescription] = useState(depense.description);
  const [montant, setMontant] = useState(depense.montant);
  const [statut, setStatut] = useState(depense.statut);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await updateDepense(depense.id, { categorie, fournisseur, description, montant: Number(montant), statut });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier la dépense" description="Mettre à jour les détails de la dépense" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Catégorie" value={categorie} onChange={(e) => setCategorie(e.target.value)} required />
        <Field label="Fournisseur" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} required />
        <Field label="Description" value={description} onChange={(e) => setDescription(e.target.value)} required />
        <Field label="Montant (DZD)" type="number" step={0.01} value={montant} onChange={(e) => setMontant(Number(e.target.value))} required min={0} />
        <SelectField label="Statut" value={statut} onChange={(e) => setStatut(e.target.value as any)}>
          <option value="Payée">Payée</option>
          <option value="À payer">À payer</option>
          <option value="En retard">En retard</option>
          <option value="En attente">En attente</option>
        </SelectField>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditFactureModal({
  facture,
  onClose,
  onUpdated,
}: {
  facture: Facture;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [fournisseur, setFournisseur] = useState(facture.fournisseur);
  const [service, setService] = useState(facture.service);
  const [montant, setMontant] = useState(facture.montant);
  const [statut, setStatut] = useState(facture.statut);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await updateDepense(facture.id, { fournisseur, service, description: service, montant: Number(montant), statut });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier la facture" description="Détails du service ou fournisseur d'énergie" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Fournisseur" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)} required />
        <Field label="Service" value={service} onChange={(e) => setService(e.target.value)} required />
        <Field label="Montant (DZD)" type="number" step={0.01} value={montant} onChange={(e) => setMontant(Number(e.target.value))} required min={0} />
        <SelectField label="Statut" value={statut} onChange={(e) => setStatut(e.target.value as any)}>
          <option value="Payée">Payée</option>
          <option value="À payer">À payer</option>
          <option value="En retard">En retard</option>
        </SelectField>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function NouvelleDepenseModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [categorie, setCategorie] = useState("Entretien & Réparations");
  const [statut, setStatut] = useState<"Payée" | "À payer" | "En attente">("Payée");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await createDepense({
        categorie,
        fournisseur: formText(form, "fournisseur"),
        description: formText(form, "description"),
        montant: Number(formText(form, "montant")),
        statut,
        typeDepense: "depense",
      });
      onCreated();
    });
  }

  return (
    <Modal title="Enregistrer une dépense résidence" description="Achats, travaux, prestataires et charges opérationnelles" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Catégorie" value={categorie} onChange={(e) => setCategorie(e.target.value)}>
            <option value="Entretien & Réparations">Entretien & Réparations</option>
            <option value="Nettoyage & Hygiène">Nettoyage & Hygiène</option>
            <option value="Sécurité & Gardiennage">Sécurité & Gardiennage</option>
            <option value="Maintenance Ascenseur">Maintenance Ascenseur</option>
            <option value="Espaces Verts">Espaces Verts</option>
            <option value="Fournitures & Petit matériel">Fournitures & Petit matériel</option>
          </SelectField>
          <Field label="Fournisseur / Prestataire" name="fournisseur" required placeholder="Ex: Plomberie Express, SARL Net" />
        </div>
        <Field label="Description de la dépense" name="description" required placeholder="Ex: Remplacement lampe hall et serrures portail" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Montant (DZD)" name="montant" type="number" step={0.01} required placeholder="Ex: 8500" min={0} />
          <SelectField label="Statut du règlement" value={statut} onChange={(e) => setStatut(e.target.value as any)}>
            <option value="Payée">Payée (Décaissée)</option>
            <option value="À payer">À payer</option>
            <option value="En attente">En attente de devis/facture</option>
          </SelectField>
        </div>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer la dépense" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function NouvelleFactureModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [fournisseur, setFournisseur] = useState("Sonelgaz (Électricité & Gaz)");
  const [statut, setStatut] = useState<"À payer" | "Payée" | "En retard">("À payer");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await createDepense({
        categorie: "Utilités & Services",
        fournisseur,
        service: formText(form, "service"),
        description: formText(form, "service"),
        periode: formText(form, "periode"),
        echeance: formText(form, "echeance"),
        montant: Number(formText(form, "montant")),
        statut,
        typeDepense: "facture",
      });
      onCreated();
    });
  }

  return (
    <Modal title="Ajouter une facture service ou Sonelgaz" description="Factures d'énergie, d'eau, télécoms ou contrats réguliers" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Organisme / Fournisseur" value={fournisseur} onChange={(e) => setFournisseur(e.target.value)}>
            <option value="Sonelgaz (Électricité & Gaz)">Sonelgaz (Électricité & Gaz)</option>
            <option value="SEAAL / ADE (Eau)">SEAAL / ADE (Eau)</option>
            <option value="Maintenance Ascenseur (Contrat)">Maintenance Ascenseur (Contrat)</option>
            <option value="Algérie Télécom (Fibre/Internet)">Algérie Télécom (Fibre/Internet)</option>
            <option value="Autre Service">Autre Service</option>
          </SelectField>
          <Field label="Service / Réf. Facture" name="service" required placeholder="Ex: Éclairage parties communes" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Période couverte" name="periode" required placeholder="Ex: 3e Trimestre 2026" />
          <Field label="Date d'échéance" name="echeance" required placeholder="Ex: 15/11/2026" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Montant à payer (DZD)" name="montant" type="number" step={0.01} required placeholder="Ex: 24500" min={0} />
          <SelectField label="Statut de la facture" value={statut} onChange={(e) => setStatut(e.target.value as any)}>
            <option value="À payer">À payer</option>
            <option value="Payée">Payée (Acquittée)</option>
            <option value="En retard">En retard</option>
          </SelectField>
        </div>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Ajouter la facture" onCancel={onClose} />
      </form>
    </Modal>
  );
}
