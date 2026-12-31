"use client";

import {
  ChevronDown,
  Phone,
  Plus,
  Printer,
  Receipt,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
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
  financeTotals,
  getFinances,
  getPaiements,
  getTousPaiements,
  payerFacture,
  updateCharge,
  updateDepense,
  type Depense,
  type DetteResident,
  type Facture,
  type FiltrePaiements,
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
  ConfirmModal,
  DataTable,
  ExportPeriodToolbar,
  Figures,
  SearchInput,
  iconButton,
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

const PAIEMENTS_PAR_PAGE = 25;

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

export default function FinancesPage() {
  const { tText, locale, formatCurrency } = useI18n();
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
  const [generant, setGenerant] = useState(false);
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
  const [pagePaiements, setPagePaiements] = useState(0);
  const [paiements, setPaiements] = useState<{ rows: Paiement[]; total: number } | null>(null);
  // Every payment of the filter, only while the list is being printed.
  const [aImprimer, setAImprimer] = useState<Paiement[] | null>(null);
  const recherche = queryPaiements.trim();
  const modePaiements = filterPaiements === "edahabia" ? "carte" : filterPaiements === "especes" ? "autre" : undefined;

  useEffect(() => {
    if (tab !== "journal") return;
    let active = true;
    // While someone types, only the last word is asked for.
    const timer = setTimeout(
      () => {
        getPaiements(pagePaiements, PAIEMENTS_PAR_PAGE, { recherche, mode: modePaiements })
          .then((res) => {
            if (!active) return;
            // The last payment of the last page was deleted: step back.
            const derniere = Math.max(0, Math.ceil(res.total / PAIEMENTS_PAR_PAGE) - 1);
            if (pagePaiements > derniere) setPagePaiements(derniere);
            else setPaiements({ rows: res.paiements, total: res.total });
            setError(null);
          })
          .catch((err) => {
            if (active) setError(describeError(err).message);
          });
      },
      recherche ? 300 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, pagePaiements, recherche, modePaiements, version]);

  const [filterFactures, setFilterFactures] = useState<"all" | "attente" | "payee">("all");

  useEffect(() => {
    let active = true;
    getFinances()
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
        // Opened from the home page: "?payeur=<resident>" (or empty, to choose) opens the payment window once.
        const demande = new URLSearchParams(window.location.search).get("payeur");
        if (demande === null) return;
        window.history.replaceState(null, "", window.location.pathname);
        const dette = dettesParResident(res.impayes).find((d) => d.mois[0]?.idUser === demande);
        if (!demande || dette) setPayeur(dette?.key ?? "");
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
  const depenses = data?.depenses ?? [];
  const factures = data?.factures ?? [];

  const {
    encaisse: totalEncaisse,
    impaye: totalImpayes,
    appele: totalChargesAppelees,
    paye: totalPaye,
    resteAPayer,
    solde: soldeTresorerie,
    tauxRecouvrement,
  } = financeTotals(data ?? { impayes, derniersPaiements: [], totaux: { encaisse: 0, nombre: 0, parCarte: 0 }, mois: { recu: 0, logements: 0, payes: 0 }, depenses, factures });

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

  const nombrePaiements = data?.totaux.nombre ?? 0;
  const edahabiaCount = data?.totaux.parCarte ?? 0;

  const filteredFactures = factures.filter((f) => {
    if (filterFactures === "attente" && f.statut === "Payée") return false;
    if (filterFactures === "payee" && f.statut !== "Payée") return false;
    return true;
  });

  const tabs: TabItem<TabId>[] = [
    { id: "impayes", label: "Impayés", count: dettes.length },
    { id: "journal", label: "Paiements", count: nombrePaiements },
    { id: "depenses", label: "Dépenses", count: depenses.length },
    { id: "factures", label: "Factures", count: factures.length },
    { id: "budget", label: "Bilan" },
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
      const parts = [`Charges créées pour ${res.libelle} : ${res.generated}.`];
      if (res.dejaExistants) parts.push(`Déjà créées avant : ${res.dejaExistants}.`);
      if (res.sansProprietaire) parts.push(`Appartements vides, sans charge : ${res.sansProprietaire}.`);
      notify(parts.map(tText).join(" "));
      setGenerant(false);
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
    .map((r) => ({ ...r, justification: [...r.fournisseurs].slice(0, 4).map((f) => tText(f)).join(", ") }))
    .sort((a, b) => b.budgetVote - a.budgetVote);
  const budgetItems = budgetPour(() => true);

  const totalBudgetVote = sum(budgetItems.map((b) => b.budgetVote));
  const totalDepenseReelleBudget = sum(budgetItems.map((b) => b.depenseReelle));
  const totalPrevisionnelN1 = sum(budgetItems.map((b) => b.previsionnelN1));
  const ecartGlobal = totalBudgetVote - totalDepenseReelleBudget;
  const tauxConsoGlobal = totalBudgetVote > 0 ? Math.round((totalDepenseReelleBudget / totalBudgetVote) * 100) : 0;

  async function tousPaiements(filtre: FiltrePaiements): Promise<Paiement[] | null> {
    try {
      return await getTousPaiements({ recherche, mode: modePaiements, ...filtre });
    } catch (err) {
      notify(describeError(err).message);
      return null;
    }
  }

  // Paper gets every payment of the filter, not only the page on screen.
  async function handlePrint() {
    if (tab !== "journal") return window.print();
    const tous = await tousPaiements({});
    if (!tous) return;
    window.addEventListener("afterprint", () => setAImprimer(null), { once: true });
    // The rows must be on the page before the browser takes its picture.
    flushSync(() => setAImprimer(tous));
    window.print();
  }

  async function handleExportCsv() {
    if (tab === "journal") {
      const tous = await tousPaiements({ debut: startDate || undefined, fin: endDate || undefined });
      if (!tous) return;
      const rows = tous.map((p) => ({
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
      header: "Logement",
      cell: (d) => (
<span className="font-semibold text-ink">{tText(d.logement)}</span>
      ),
    },
    {
      header: "Résident",
      cell: (d) => (
        <div className="flex items-center gap-2.5">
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
          <Pill tone={monthsTone(d.mois.length)}>{tText(`${d.mois.length} mois de retard`)}</Pill>
          <ChevronDown className={`h-4 w-4 text-stone-500 transition ${ouvert === d.key ? "rotate-180" : ""}`} aria-hidden />
        </button>
      ),
    },
    { header: "Total dû", cell: (d) => <Mono strong>{formatDZD(d.total)}</Mono> },
    {
      header: "Actions",
      align: "right",
      cell: (d) => (
        <span className="inline-flex items-center gap-2">
          <button type="button" onClick={() => setPayeur(d.key)} className={button("secondary", "sm")}>
            {tText("Encaisser")}
          </button>
          <button
            type="button"
            onClick={() => setRelancant(d)}
            className={button("secondary", "sm")}
            title={tText("Relancer & Mise en demeure officielle")}
          >
            {tText("Relancer")}
          </button>
          <a href={`tel:${d.mois[0]!.telephone}`} className={iconButton} title={`${tText("Appeler")} ${d.resident}`} aria-label={`${tText("Appeler")} ${d.resident}`}>
            <Phone className="h-4 w-4" aria-hidden />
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
          <div>
            <span className="block font-medium text-ink">{p.resident}</span>
            <span className="block text-xs text-stone-600">{tText("Encaissé par :")}{" "}{tText(p.encaissePar || "Syndic")}</span>
          </div>
        </div>
      ),
    },
    { header: "Mode", cell: (p) => tText(p.mode) },
    { header: "Référence", cell: (p) => <Mono>{p.reference}</Mono> },
    { header: "Montant", align: "right", cell: (p) => <Mono strong>{formatDZD(p.montant)}</Mono> },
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
    { header: "Catégorie", cell: (d) => tText(d.categorie) },
    { header: "Fournisseur", cell: (d) => <span className="font-semibold text-ink">{tText(d.fournisseur)}</span> },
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
      header: "Actions",
      align: "right",
      cell: (f) => (
        <span className="inline-flex items-center gap-2">
          {f.statut !== "Payée" && (
            <button type="button" onClick={() => void handlePayerFacture(f)} className={button("secondary", "sm")}>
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
        title="Finances"
        actions={
          tab === "depenses" ? (
            <button type="button" onClick={() => setAddingDepense(true)} className={button("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              {tText("Nouvelle dépense")}
            </button>
          ) : tab === "factures" ? (
            <button type="button" onClick={() => setAddingFacture(true)} className={button("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              {tText("Nouvelle facture")}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setGenerant(true)} className={button("secondary")}>
                {tText("Créer les charges du mois")}
              </button>
              <button type="button" onClick={() => setPayeur("")} className={button("primary")}>
                {tText("Encaisser un paiement")}
              </button>
            </>
          )
        }
      />

      {error && <FormError error={{ message: error, details: [] }} />}

      {/* Without an answer from the server there are no figures: zeros would read as "all paid". */}
      {data && (
        <>
          <Figures
            items={[
              vueBatiment
                ? { label: "Encaissé dans le bâtiment", value: formatCurrency(totalEncaisse) }
                : {
                    label: "Argent disponible",
                    value: formatCurrency(soldeTresorerie),
                    hint: `${formatCurrency(totalEncaisse)} encaissés`,
                    danger: soldeTresorerie < 0,
                  },
              {
                label: "Charges payées",
                value: tauxRecouvrement === null ? "—" : `${tauxRecouvrement}%`,
                hint: `sur ${formatCurrency(totalChargesAppelees)} demandés`,
              },
              {
                label: "Impayés",
                value: formatCurrency(totalImpayes),
                hint: dettes.length === 0 ? "Aucun résident" : dettes.length === 1 ? "1 résident" : `${dettes.length} résidents`,
              },
              {
                label: "Dépenses payées",
                value: formatCurrency(totalPaye),
                hint: resteAPayer > 0 ? `${formatCurrency(resteAPayer)} à payer` : "Rien à payer",
              },
            ]}
          />

          <Tabs tabs={tabs} active={tab} onChange={setTab} />

          <ExportPeriodToolbar
            startDate={startDate}
            endDate={endDate}
            onPeriodChange={
              tab === "impayes"
                ? undefined
                : (start, end) => {
                    setStartDate(start);
                    setEndDate(end);
                  }
            }
            onExportCsv={() => void handleExportCsv()}
            onPrint={() => void handlePrint()}
          />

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
                        { id: "all", label: "Tous", count: dettes.length },
                        { id: "critique", label: "3 mois et plus", count: critiquesCount },
                        { id: "recent", label: "1 ou 2 mois", count: dettes.length - critiquesCount },
                      ]}
                    />
                    <SearchInput value={queryImpayes} onChange={setQueryImpayes} placeholder="Rechercher..." />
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
                rows={aImprimer ?? paiements?.rows ?? []}
                rowKey={(p) => p.id}
                pageSize={PAIEMENTS_PAR_PAGE}
                remote={{ page: pagePaiements, total: paiements?.total ?? 0, onPage: setPagePaiements }}
                toolbar={
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <FacetFilter
                      value={filterPaiements}
                      onChange={(v) => {
                        setFilterPaiements(v);
                        setPagePaiements(0);
                      }}
                      options={[
                        { id: "all", label: "Tous", count: nombrePaiements },
                        { id: "edahabia", label: "Edahabia / CIB", count: edahabiaCount },
                        { id: "especes", label: "Autres", count: nombrePaiements - edahabiaCount },
                      ]}
                    />
                    <SearchInput
                      value={queryPaiements}
                      onChange={(v) => {
                        setQueryPaiements(v);
                        setPagePaiements(0);
                      }}
                      placeholder="Rechercher..." />
                  </div>
                }
                empty={paiements === null ? "Chargement..." : "Aucun paiement ne correspond aux critères de recherche."}
              />
            </div>
          )}

          {tab === "depenses" && (
            <div className="space-y-4">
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
                    { id: "all", label: "Toutes", count: factures.length },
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
              <Figures
                items={[
                  { label: "Total engagé", value: formatCurrency(totalBudgetVote) },
                  { label: "Payé", value: formatCurrency(totalDepenseReelleBudget), hint: `${tauxConsoGlobal}% du total` },
                  { label: "Reste à payer", value: formatCurrency(ecartGlobal) },
                  { label: "En retard", value: formatCurrency(totalPrevisionnelN1), danger: totalPrevisionnelN1 > 0 },
                ]}
              />

              {/* Budget Table */}
              <div className={`${card} overflow-hidden`}>
                <h2 className="px-5 pb-1 pt-5 text-base font-semibold text-ink">{tText("Dépenses par catégorie")}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm print:text-xs [&_td]:whitespace-nowrap">
                    <thead className="border-b border-stone-200 text-xs text-stone-600">
                      <tr>
                        <th className="px-4 py-3 text-start font-medium">{tText("Catégorie")}</th>
                        <th className="px-4 py-3 text-end font-medium">{tText("Engagé")}</th>
                        <th className="px-4 py-3 text-end font-medium">{tText("Payé")}</th>
                        <th className="px-4 py-3 text-center font-medium">{tText("Payé (%)")}</th>
                        <th className="px-4 py-3 text-end font-medium">{tText("Reste (DZD)")}</th>
                        <th className="px-4 py-3 text-end font-medium">{tText("En retard")}</th>
                        <th className="px-4 py-3 text-start font-medium">{tText("Fournisseurs")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {budgetItems.map((b) => {
                        const variance = b.budgetVote - b.depenseReelle;
                        const pct = b.budgetVote > 0 ? Math.round((b.depenseReelle / b.budgetVote) * 100) : 0;
                        return (
                          <tr key={b.id} className="hover:bg-stone-50/70 transition">
                            <td className="px-4 py-3 font-semibold text-ink">{tText(b.categorie)}</td>
                            <td className="px-4 py-3 text-end tabular-nums font-medium">{formatDZD(b.budgetVote)}</td>
                            <td className="px-4 py-3 text-end tabular-nums font-medium">{formatDZD(b.depenseReelle)}</td>
                            <td className="px-4 py-3 text-center tabular-nums">{pct}%</td>
                            <td className={`px-4 py-3 text-end tabular-nums font-medium ${variance < 0 ? "text-red-700" : ""}`}>
                              {formatDZD(variance)}
                            </td>
                            <td className="px-4 py-3 text-end tabular-nums font-bold text-ink">{formatDZD(b.previsionnelN1)}</td>
                            <td className="px-4 py-3 text-stone-500 max-w-xs">{b.justification}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="border-t border-stone-300 font-semibold text-ink">
                      <tr>
                        <td className="px-4 py-3 ">{tText("Total")}</td>
                        <td className="px-4 py-3 text-end tabular-nums text-sm">{formatDZD(totalBudgetVote)}</td>
                        <td className="px-4 py-3 text-end tabular-nums text-sm">{formatDZD(totalDepenseReelleBudget)}</td>
                        <td className="px-4 py-3 text-center text-sm ">{tauxConsoGlobal}%</td>
                        <td className={`px-4 py-3 text-end tabular-nums text-sm ${ecartGlobal < 0 ? "text-red-700" : ""}`}>
                          {formatDZD(ecartGlobal)}
                        </td>
                        <td className="px-4 py-3 text-end tabular-nums text-sm">{formatDZD(totalPrevisionnelN1)}</td>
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
                    <h2 className="text-lg font-semibold text-ink">{tText("Bilan financier de la résidence")}</h2>
                    <p className="text-sm text-stone-600">{tText("À imprimer et à signer")}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className={`${button("secondary")} print:hidden`}
                    >
                      <Printer className="h-4 w-4" aria-hidden />
                      {tText("Imprimer le bilan")}
                    </button>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  {/* Recettes de l'exercice */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-ink">
                      {tText("Recettes")}
                    </h3>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Charges encaissées")}</span>
                        <span className="tabular-nums font-bold text-ink">{formatDZD(totalEncaisse)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Impayés")}</span>
                        <span className="tabular-nums font-semibold text-ink">{formatDZD(totalImpayes)}</span>
                      </div>
                      <div className="flex justify-between pt-2 font-bold text-sm text-ink border-t border-stone-300">
                        <span>{tText("Total demandé")}</span>
                        <span className="tabular-nums">{formatDZD(totalEncaisse + totalImpayes)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Charges de l'exercice */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-ink">
                      {tText("Dépenses")}
                    </h3>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Dépenses et factures payées")}</span>
                        <span className="tabular-nums font-bold text-ink">{formatDZD(totalPaye)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-stone-200">
                        <span className="text-stone-600">{tText("Dépenses et factures restant à payer")}</span>
                        <span className="tabular-nums font-semibold text-stone-700">{formatDZD(resteAPayer)}</span>
                      </div>
                      <div className="flex justify-between pt-2 font-bold text-sm text-ink border-t border-stone-300">
                        <span>{tText("Total des dépenses")}</span>
                        <span className="tabular-nums">{formatDZD(totalPaye + resteAPayer)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Synthesis & Signatures */}
                <div hidden={vueBatiment} className="border-t border-stone-300 pt-4 text-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-ink">
                        {tText("Argent disponible :")} {formatDZD(soldeTresorerie)}
                      </p>
                      </div>
                    <div className="text-end">
                      <span className="tabular-nums text-stone-600">{tText("Charges payées :")} </span>
                      <span className="tabular-nums font-semibold text-ink">{tText(tauxRecouvrement === null ? "—" : `${tauxRecouvrement}%`)}</span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 sm:grid-cols-2 border-t border-stone-200 pt-6 text-xs text-stone-600">
                  <div>
                    <p className="font-bold text-ink">{tText("Pour le Syndic de Copropriété")}</p>
                    <p className="text-xs text-stone-600">{tText("Certifié sincère et conforme aux registres de la résidence")}</p>
                    <div className="mt-2 h-16 w-40 rounded border border-dashed border-stone-300 flex items-center justify-center text-xs text-stone-500">
                      {tText("Signature & Cachet Syndic")}
                    </div>
                  </div>
                  <div className="sm:text-end">
                    <p className="font-bold text-ink">{tText("Pour le Conseil Syndical")}</p>
                    <p className="text-xs text-stone-600">{tText("Visa d'approbation des comptes")}</p>
                    <div className="mt-2 sm:ms-auto h-16 w-40 rounded border border-dashed border-stone-300 flex items-center justify-center text-xs text-stone-500">
                      {tText("Signature Président Conseil")}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {generant && (
        <Modal title="Créer les charges du mois" description="Une charge est créée pour chaque logement habité. Les charges déjà créées ne sont pas doublées." onClose={() => setGenerant(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGenererCharges();
            }}
            className="space-y-4"
          >
            <Field label="Mois" type="month" required value={periode} onChange={(e) => setPeriode(e.target.value)} />
            <ModalActions submitting={generating} label="Créer les charges" onCancel={() => setGenerant(false)} />
          </form>
        </Modal>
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
