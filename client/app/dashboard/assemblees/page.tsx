"use client";

import { useI18n } from "@/lib/i18n";
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Gavel,
  History,
  Hourglass,
  Layers,
  Maximize2,
  Minimize2,
  Percent,
  Plus,
  Printer,
  ScrollText,
  Search,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  Tv,
  Users2,
  Vote,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { formatDZD } from "@/lib/format";
import { ModalActions, SelectField, formText, useSubmit } from "../forms";
import {
  ActionGroup,
  Avatar,
  DataTable,
  ExportPeriodToolbar,
  FacetFilter,
  Field,
  FormError,
  Modal,
  Mono,
  PageHeader,
  Pill,
  Tabs,
  button,
  card,
  downloadCsv,
  useToast,
  type Column,
  type TabItem,
  type Tone,
} from "../ui";

type TabId = "sessions" | "resolutions";

import {
  addResolution,
  createAssemblee,
  getAssemblees,
  recordVote,
  type AssembleeSession,
  type MajoriteType,
  type Resolution,
} from "@/lib/assemblees-api";
import { ResidencePicker, useResidenceScope } from "../residence-picker";
import { ReadOnlyNotice, useCanManageResidence } from "../permissions";
import { describeError } from "../ui";

export type { AssembleeSession, MajoriteType, Resolution };

export default function AssembleesPage() {
  const { t, tText, locale, isRTL } = useI18n();
  const notify = useToast();
  const [tab, setTab] = useState<TabId>("sessions");

  const scope = useResidenceScope();
  const canManage = useCanManageResidence();
  const [sessions, setSessions] = useState<AssembleeSession[]>([]);
  const [resolutions, setResolutions] = useState<Resolution[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  // Voting weight entered for the flat currently voting (its quote-part in tantièmes).
  const [voteTantiemes, setVoteTantiemes] = useState(25);

  useEffect(() => {
    if (!scope.ready) return;
    let active = true;
    getAssemblees(scope.query)
      .then((data) => {
        if (!active) return;
        setSessions(data.sessions);
        setResolutions(data.resolutions);
        setLoadError(null);
      })
      .catch((err) => active && setLoadError(describeError(err).message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [scope.ready, scope.query, version]);

  const [selectedSessionForPv, setSelectedSessionForPv] = useState<AssembleeSession | null>(null);
  const [votingResolution, setVotingResolution] = useState<Resolution | null>(null);

  const [addingSession, setAddingSession] = useState(false);
  const [addingResolution, setAddingResolution] = useState(false);
  const [projectionMode, setProjectionMode] = useState(false);
  const [currentResIndex, setCurrentResIndex] = useState(0);

  const [query, setQuery] = useState("");
  const [filterStatut, setFilterStatut] = useState<"all" | "en_cours" | "cloturee" | "convoquee">("all");

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const [startDate, setStartDate] = useState(`${now.getFullYear()}-01-01`);
  const [endDate, setEndDate] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!projectionMode) return;
      if (e.key === "Escape") {
        setProjectionMode(false);
      } else if (e.key === "ArrowRight") {
        setCurrentResIndex((prev) => (prev < resolutions.length - 1 ? prev + 1 : prev));
      } else if (e.key === "ArrowLeft") {
        setCurrentResIndex((prev) => (prev > 0 ? prev - 1 : prev));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [projectionMode, resolutions.length]);

  const tabs: TabItem<TabId>[] = [
    { id: "sessions", label: "Sessions d'AG & Convocations", icon: ScrollText, count: sessions.length },
    { id: "resolutions", label: "Votes des Résolutions", icon: Vote, count: resolutions.length },
  ];

  const activeSession = sessions[0];
  const quorumPct = activeSession ? Math.round((activeSession.quorumTantiemes / activeSession.quorumTotal) * 100) : 0;
  const quorumAtteint = quorumPct >= 50;

  const totalResolutionsApprouvees = resolutions.filter((r) => r.statut === "Approuvée").length;
  const totalResolutionsEnCours = resolutions.filter((r) => r.statut === "En cours").length;

  // The server records the vote, enforces one vote per flat and the residence's total
  // tantièmes, and applies the majority rule (Art. 24 / 25 / 26).
  async function handleVote(resId: string, type: "pour" | "contre" | "abstention", tantiemesVote: number) {
    const target = resolutions.find((r) => r.id === resId);
    if (!target) return;
    if (!Number.isInteger(tantiemesVote) || tantiemesVote < 1) {
      notify("Indiquez les tantièmes du copropriétaire (nombre entier positif).");
      return;
    }
    try {
      const updated = await recordVote(target.sessionId, resId, { choix: type, tantiemes: tantiemesVote }, scope.query);
      setResolutions((prev) => prev.map((r) => (r.id === resId ? updated : r)));
      setSessions((prev) => prev.map((s) => (s.id === target.sessionId && s.statut === "Convoquée" ? { ...s, statut: "En cours" } : s)));
      notify(`Vote « ${type.toUpperCase()} » (${tantiemesVote} tantièmes) enregistré. Statut : ${updated.statut}.`);
      setVotingResolution(null);
    } catch (err) {
      notify(describeError(err).message);
    }
  }

  function handleExportCsv() {
    if (tab === "sessions") {
      const rows = sessions.map((s) => ({
        Titre: s.titre,
        Type: s.type,
        Date: s.date,
        Heure: s.heure,
        Lieu: s.lieu,
        "Quorum (Tantièmes)": `${s.quorumTantiemes} / ${s.quorumTotal}`,
        Statut: s.statut,
        "Président de séance": s.presidentsSeance,
      }));
      downloadCsv(rows, `assemblees-generales-${startDate}_${endDate}.csv`);
      notify("Export CSV des sessions d'AG généré.");
    } else {
      const rows = resolutions.map((r) => ({
        "N°": r.numero,
        Titre: r.titre,
        Description: r.description,
        "Majorité requise": r.majoriteRequise,
        "Pour (Tantièmes)": r.pourTantiemes,
        "Contre (Tantièmes)": r.contreTantiemes,
        "Abstention (Tantièmes)": r.abstentionTantiemes,
        "Total Votants": r.totalVotants,
        Résultat: r.statut,
      }));
      downloadCsv(rows, `resolutions-votes-${startDate}_${endDate}.csv`);
      notify("Export CSV des votes de résolutions généré.");
    }
  }

  const sessionColumns: Column<AssembleeSession>[] = [
    {
      header: "Session d'Assemblée Générale",
      cell: (s) => (
        <div>
          <span className="block font-bold text-ink">{s.titre}</span>
          <span className="block text-xs text-stone-500">
            {s.type === "AGO" ? "Assemblée Générale Ordinaire (Annuelle)" : "Assemblée Générale Extraordinaire"}
          </span>
        </div>
      ),
    },
    {
      header: "Date & Lieu",
      cell: (s) => (
        <div>
          <span className="block font-medium text-stone-700">{s.date} {tText("à")} {s.heure}</span>
          <span className="block text-xs text-stone-500">{s.lieu}</span>
        </div>
      ),
    },
    {
      header: "Quorum Tantièmes",
      cell: (s) => {
        const pct = Math.round((s.quorumTantiemes / s.quorumTotal) * 100);
        return (
          <div>
            <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-ink">
              <span>{s.quorumTantiemes} / {s.quorumTotal}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded ${pct >= 50 ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                {pct}%
              </span>
            </div>
            <span className="text-[10px] text-stone-400">
              {pct >= 50 ? tText("Quorum légal réuni (Art. 24)") : tText("Quorum insuffisant (2e convocation)")}
            </span>
          </div>
        );
      },
    },
    {
      header: "Statut",
      cell: (s) => {
        const tone: Tone = s.statut === "Clôturée" ? "success" : s.statut === "En cours" ? "brand" : "warning";
        return <Pill tone={tone}>{tText(s.statut)}</Pill>;
      },
    },
    {
      header: "Actions",
      align: "right",
      cell: (s) => (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setSelectedSessionForPv(s)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 shadow-xs hover:bg-stone-50"
          >
            <FileCheck2 className="h-3.5 w-3.5 text-brand" aria-hidden />
            {tText("PV d'AG Officiel")}
          </button>
        </div>
      ),
    },
  ];

  const resolutionColumns: Column<Resolution>[] = [
    {
      header: "Résolution & Ordre du Jour",
      cell: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-stone-100 text-[10px] font-black text-ink">
              {r.numero}
            </span>
            <span className="font-bold text-ink">{r.titre}</span>
          </div>
          <p className="mt-0.5 text-xs text-stone-500 line-clamp-1 max-w-md">{r.description}</p>
        </div>
      ),
    },
    {
      header: "Majorité Requise",
      cell: (r) => <Pill tone={r.majoriteRequise.includes("Art. 24") ? "neutral" : "brand"}>{r.majoriteRequise}</Pill>,
    },
    {
      header: "Répartition des Tantièmes",
      cell: (r) => {
        const total = r.pourTantiemes + r.contreTantiemes + r.abstentionTantiemes;
        const pctPour = total > 0 ? Math.round((r.pourTantiemes / total) * 100) : 0;
        return (
          <div className="space-y-1 min-w-[150px]">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-emerald-700 font-bold">{r.pourTantiemes} Pour ({pctPour}%)</span>
              <span className="text-red-700 font-semibold">{r.contreTantiemes} Contre</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200 flex">
              <div style={{ width: `${pctPour}%` }} className="bg-emerald-500" />
              <div style={{ width: `${100 - pctPour}%` }} className="bg-red-400" />
            </div>
            <p className="text-[10px] text-stone-400">{r.totalVotants} copropriétaires ayant voté</p>
          </div>
        );
      },
    },
    {
      header: "Résultat du Vote",
      cell: (r) => {
        const tone: Tone = r.statut === "Approuvée" ? "success" : r.statut === "Rejetée" ? "danger" : "warning";
        return <Pill tone={tone}>{r.statut}</Pill>;
      },
    },
    {
      header: "Action",
      align: "right",
      cell: (r) => (
        <button
          type="button"
          onClick={() => setVotingResolution(r)}
          className={button("primary", "sm")}
        >
          <Vote className="h-3.5 w-3.5" aria-hidden />
          Voter
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ScrollText}
        title={tText("Assemblées Générales & Votes en Ligne")}
        subtitle={tText("Convocations des copropriétaires, calcul du quorum en tantièmes, vote des résolutions et PV certifié")}
        actions={
          <>
            <ResidencePicker scope={scope} />
            <button
              type="button"
              onClick={() => setProjectionMode(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 transition shadow-xs"
              title="Lancer le mode projection plein écran pour grand écran ou vidéo-projecteur"
            >
              <Tv className="h-4 w-4 text-indigo-600" aria-hidden />
              {t.assemblees.modeProjection}
            </button>
            {canManage && (
              <>
                <button type="button" onClick={() => setAddingSession(true)} className={button("secondary")}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {tText("Convoquer une AG")}
                </button>
                <button type="button" onClick={() => setAddingResolution(true)} disabled={!sessions.some((s) => s.statut !== "Clôturée")} className={button("primary")}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {tText("Nouvelle Résolution")}
                </button>
              </>
            )}
          </>
        }
      />

      {!canManage && <ReadOnlyNotice />}
      {loadError && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}
      {loading && !loadError && <p className="text-sm text-stone-500">{tText("Chargement des assemblées...")}</p>}
      {!loading && !loadError && sessions.length === 0 && (
        <div className={`${card} p-6 text-center text-sm text-stone-500`}>
          {tText("Aucune Assemblée Générale pour le moment.")} {canManage && tText("Commencez par « Convoquer une AG ».")}
        </div>
      )}

      {/* AG Executive KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
            <span>{tText("Prochaine AG Planifiée")}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-brand">
              <CalendarDays className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-base font-extrabold tracking-tight text-ink">
            {activeSession ? `${activeSession.date} · ${activeSession.heure}` : tText("Aucune AG en cours")}
          </p>
          <p className="mt-1 text-xs text-stone-500 truncate">{activeSession?.lieu || tText("À définir")}</p>
        </div>

        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
            <span>{tText("Quorum des Tantièmes")}</span>
            <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${quorumAtteint ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"}`}>
              <Percent className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{quorumPct}%</p>
          <div className="mt-1 flex items-center justify-between text-xs">
            <span className="font-mono text-stone-500">{activeSession?.quorumTantiemes} / {activeSession?.quorumTotal} {tText("Tantièmes")}</span>
            <span className={`font-semibold ${quorumAtteint ? "text-emerald-700" : "text-red-700"}`}>
              {quorumAtteint ? tText("Quorum Réuni") : tText("Quorum Non Atteint")}
            </span>
          </div>
        </div>

        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
            <span>{tText("Résolutions Adoptées")}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">
            {totalResolutionsApprouvees} / {resolutions.length}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {totalResolutionsEnCours} {tText(totalResolutionsEnCours > 1 ? "résolutions en cours de délibération" : "résolution en cours de délibération")}
          </p>
        </div>

        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
            <span>{tText("Feuille d'Émargement")}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-100 text-stone-700">
              <Users2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{tText("36 Copropriétaires")}</p>
          <p className="mt-1 text-xs text-stone-500">{tText("Présents en séance ou avec procuration")}</p>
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
        title={tText("Période des Assemblées")}
      />

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === "sessions" && (
        <DataTable
          columns={sessionColumns}
          rows={sessions}
          rowKey={(s) => s.id}
          empty={tText("Aucune session d'Assemblée Générale planifiée.")}
        />
      )}

      {tab === "resolutions" && (
        <DataTable
          columns={resolutionColumns}
          rows={resolutions}
          rowKey={(r) => r.id}
          empty={tText("Aucune résolution soumise à l'ordre du jour.")}
        />
      )}

      {/* Modal: Official Procès-Verbal (PV d'AG) */}
      {selectedSessionForPv && (
        <Modal
          title="Procès-Verbal Officiel d'Assemblée Générale (PV d'AG)"
          description="Document juridique certifié consignant l'ensemble des votes, délibérations et résolutions de la copropriété."
          onClose={() => setSelectedSessionForPv(null)}
        >
          <div id="pv-ag-print" className="space-y-6 text-sm text-stone-800">
            <div className="flex items-start justify-between border-b border-stone-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white font-black text-sm">C</span>
                  <span className="text-base font-extrabold tracking-tight text-ink">CITY SYNDIC</span>
                </div>
                <h3 className="mt-2 font-extrabold text-base text-ink">{selectedSessionForPv.titre}</h3>
                <p className="text-xs text-stone-500">
                  {tText("Tenue le")} {selectedSessionForPv.date} {tText("à")} {selectedSessionForPv.heure} · {selectedSessionForPv.lieu}
                </p>
              </div>
              <div className="text-end">
                <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                  {tText("PV OFFICIEL CERTIFIÉ")}
                </span>
                <p className="mt-1 font-mono text-xs text-stone-400">Réf : PV-AG-{selectedSessionForPv.date.slice(0, 4)}</p>
              </div>
            </div>

            {/* Bureau de Séance & Quorum */}
            <div className="grid gap-4 sm:grid-cols-2 rounded-xl bg-stone-50 p-4 border border-stone-200 text-xs">
              <div>
                <p className="font-bold uppercase tracking-wider text-stone-500">Bureau de Séance Élu</p>
                <p className="mt-1 text-stone-700"><strong>Président de séance : </strong>{selectedSessionForPv.presidentsSeance}</p>
                <p className="mt-0.5 text-stone-700"><strong>Scrutateurs : </strong>{selectedSessionForPv.scrutateurs}</p>
                <p className="mt-0.5 text-stone-700"><strong>Secrétaire : </strong>{selectedSessionForPv.secretaire}</p>
              </div>
              <div>
                <p className="font-bold uppercase tracking-wider text-stone-500">Constat de la Représentation & Quorum</p>
                <p className="mt-1 text-stone-700">
                  Total tantièmes représentés : <strong className="font-mono text-emerald-700">{selectedSessionForPv.quorumTantiemes} / {selectedSessionForPv.quorumTotal}</strong>
                </p>
                <p className="mt-0.5 text-stone-600">
                  Le quorum légal de la moitié au moins des tantièmes de la copropriété étant réuni, l&apos;Assemblée Générale est déclarée régulièrement constituée et peut valablement délibérer.
                </p>
              </div>
            </div>

            {/* Resolutions details */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Délibérations & Résultats des Votes par Résolution
              </h4>
              <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl overflow-hidden">
                {resolutions.map((res) => (
                  <div key={res.id} className="p-3.5 bg-white text-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-ink">
                        Résolution n°{res.numero} : {res.titre}
                      </p>
                      <Pill tone={res.statut === "Approuvée" ? "success" : res.statut === "Rejetée" ? "danger" : "warning"}>
                        {res.statut}
                      </Pill>
                    </div>
                    <p className="text-stone-500 text-[11px]">{res.description}</p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-stone-600 pt-1">
                      <span className="text-emerald-700 font-semibold">Pour : {res.pourTantiemes} tantièmes ({res.pourVotes} voix)</span>
                      <span className="text-red-700 font-semibold">Contre : {res.contreTantiemes} tantièmes ({res.contreVotes} voix)</span>
                      <span className="text-stone-500">Abstention : {res.abstentionTantiemes} tantièmes</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Signatures zone */}
            <div className="grid gap-4 sm:grid-cols-3 border-t border-stone-200 pt-4 text-xs text-stone-600">
              <div>
                <p className="font-bold text-ink">{tText("Le Président de Séance")}</p>
                <div className="mt-2 h-14 w-full rounded border border-dashed border-stone-300 flex items-center justify-center text-[10px] text-stone-400 italic">
                  {tText("Signature")}
                </div>
              </div>
              <div>
                <p className="font-bold text-ink">{tText("Les Scrutateurs")}</p>
                <div className="mt-2 h-14 w-full rounded border border-dashed border-stone-300 flex items-center justify-center text-[10px] text-stone-400 italic">
                  {tText("Signature")}s
                </div>
              </div>
              <div>
                <p className="font-bold text-ink">{tText("Le Secrétaire (Syndic)")}</p>
                <div className="mt-2 h-14 w-full rounded border border-dashed border-stone-300 flex items-center justify-center text-[10px] text-stone-400 italic">
                  {tText("Cachet & Signature")}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-stone-200 pt-4 print:hidden">
              <button type="button" onClick={() => setSelectedSessionForPv(null)} className={button("secondary")}>
                {tText("Fermer")}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className={button("primary")}
              >
                <Printer className="h-4 w-4" aria-hidden />
                {tText("Imprimer le PV Officiel (PDF)")}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Interactive Vote on a Resolution */}
      {votingResolution && (
        <Modal
          title={`Vote : Résolution n°${votingResolution.numero}`}
          description={votingResolution.titre}
          onClose={() => setVotingResolution(null)}
        >
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2">
              <p className="text-stone-700 leading-relaxed">{votingResolution.description}</p>
              <div className="flex items-center gap-2">
                <span className="text-stone-500">Majorité requise :</span>
                <Pill>{votingResolution.majoriteRequise}</Pill>
              </div>
            </div>

            <label className="flex flex-wrap items-center gap-3 text-sm font-bold text-ink">
              Tantièmes du copropriétaire qui vote :
              <input
                type="number"
                min={1}
                step={1}
                value={voteTantiemes}
                onChange={(e) => setVoteTantiemes(Math.max(1, Math.floor(Number(e.target.value) || 0)))}
                className="w-24 rounded-lg border border-stone-300 px-2 py-1 font-mono text-sm"
              />
            </label>
            <p className="font-bold text-ink text-sm">Choix du copropriétaire :</p>

            <div className="grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => void handleVote(votingResolution.id, "pour", voteTantiemes)}
                className="flex flex-col items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900 hover:bg-emerald-100 transition shadow-xs"
              >
                <ThumbsUp className="h-6 w-6 text-emerald-600" />
                <span className="font-bold text-sm">Voter POUR</span>
                <span className="text-[10px] text-emerald-700 font-mono">+{voteTantiemes} tantièmes</span>
              </button>

              <button
                type="button"
                onClick={() => void handleVote(votingResolution.id, "contre", voteTantiemes)}
                className="flex flex-col items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 hover:bg-red-100 transition shadow-xs"
              >
                <ThumbsDown className="h-6 w-6 text-red-600" />
                <span className="font-bold text-sm">Voter CONTRE</span>
                <span className="text-[10px] text-red-700 font-mono">+{voteTantiemes} tantièmes</span>
              </button>

              <button
                type="button"
                onClick={() => void handleVote(votingResolution.id, "abstention", voteTantiemes)}
                className="flex flex-col items-center gap-2 rounded-xl border border-stone-300 bg-stone-50 p-4 text-stone-800 hover:bg-stone-100 transition shadow-xs"
              >
                <Hourglass className="h-6 w-6 text-stone-500" />
                <span className="font-bold text-sm">S&apos;ABSTENIR</span>
                <span className="text-[10px] text-stone-500 font-mono">+{voteTantiemes} tantièmes</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Convoquer une AG */}
      {addingSession && (
        <Modal
          title="Convoquer une Assemblée Générale"
          description="Planification de la session d'AG et convocation des copropriétaires avec ordre du jour"
          onClose={() => setAddingSession(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void createAssemblee(
                {
                  titre: formText(form, "titre"),
                  type: formText(form, "type") === "AGE" ? "AGE" : "AGO",
                  date: formText(form, "date"),
                  heure: formText(form, "heure") || "18:00",
                  lieu: formText(form, "lieu") || "Hall d'honneur",
                },
                scope.query,
              )
                .then((created) => {
                  setSessions((prev) => [created, ...prev]);
                  setAddingSession(false);
                  notify("Assemblée Générale convoquée avec succès.");
                })
                .catch((err) => notify(describeError(err).message));
            }}
            className="space-y-4"
          >
            <Field label="Titre de l'Assemblée Générale" name="titre" required defaultValue={tText("Assemblée Générale Extraordinaire")} autoFocus />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Type d'Assemblée" name="type" defaultValue="AGO">
                <option value="AGO">{tText("AGO · Assemblée Générale Ordinaire Annuelle")}</option>
                <option value="AGE">{tText("AGE · Assemblée Générale Extraordinaire")}</option>
              </SelectField>
              <Field label="Lieu de tenue" name="lieu" required defaultValue={tText("Salle de réunion / Hall principal")} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date de l'AG" name="date" type="date" required defaultValue="2026-12-10" />
              <Field label="Heure de convocation" name="heure" type="time" required defaultValue="18:30" />
            </div>
            <ModalActions submitting={false} label="Envoyer les Convocations" onCancel={() => setAddingSession(false)} />
          </form>
        </Modal>
      )}

      {/* Modal: Nouvelle Résolution */}
      {addingResolution && (
        <Modal
          title="Soumettre une Résolution à l'Ordre du Jour"
          description="Création d'un projet de résolution à soumettre au vote des copropriétaires"
          onClose={() => setAddingResolution(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              // Added to the most recent assembly that is still open.
              const session = sessions.find((s) => s.statut !== "Clôturée");
              if (!session) {
                notify("Convoquez d'abord une Assemblée Générale.");
                return;
              }
              void addResolution(
                session.id,
                {
                  titre: formText(form, "titre"),
                  description: formText(form, "description") || formText(form, "titre"),
                  majoriteRequise: formText(form, "majorite") as MajoriteType,
                },
                scope.query,
              )
                .then((created) => {
                  setResolutions((prev) => [...prev, created]);
                  setAddingResolution(false);
                  notify("Résolution ajoutée à l'ordre du jour avec succès.");
                })
                .catch((err) => notify(describeError(err).message));
            }}
            className="space-y-4"
          >
            <Field label="Titre de la résolution" name="titre" required placeholder="Ex: Travaux d'étanchéité terrasse Bloc B" autoFocus />
            <Field label="Description détaillée & Motivation" name="description" placeholder="Ex: Remplacement du complexe d'étanchéité suite à infiltration..." />
            <SelectField label="Majorité requise par la Loi" name="majorite" defaultValue="Art. 24 (Majorité simple)">
              <option value="Art. 24 (Majorité simple)">{tText("Art. 24 · Majorité simple (Entretien courant, budget)")}</option>
              <option value="Art. 25 (Majorité absolue)">{tText("Art. 25 · Majorité absolue (Travaux importants, contrats)")}</option>
              <option value="Art. 26 (Double majorité)">{tText("Art. 26 · Double majorité (Modification du règlement)")}</option>
            </SelectField>
            <ModalActions submitting={false} label="Inscrire la Résolution" onCancel={() => setAddingResolution(false)} />
          </form>
        </Modal>
      )}
      {/* MODE PROJECTION PLEIN ÉCRAN / VIDÉOPROJECTEUR */}
      {projectionMode && (
        <div className="fixed inset-0 z-50 flex flex-col justify-between bg-stone-950 p-6 sm:p-10 text-white overflow-y-auto animate-in fade-in duration-200">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-800 pb-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white font-black text-base shadow-lg">
                C
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs uppercase tracking-widest text-brand font-black">
                    {tText("CITY SYNDIC PROJECTION")}
                  </span>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    {tText("SÉANCE EN DIRECT")}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-black text-white">{activeSession?.titre}</h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="rounded-xl border border-stone-800 bg-stone-900/90 px-4 py-2 text-end">
                <span className="block text-[10px] font-mono uppercase tracking-wider text-stone-400">
                  {tText("Quorum Constaté")}
                </span>
                <span className="font-mono text-lg font-black text-emerald-400">
                  {activeSession?.quorumTantiemes} / {activeSession?.quorumTotal} {tText("Tantièmes")} ({quorumPct}%)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setProjectionMode(false)}
                className="flex items-center gap-2 rounded-xl border border-stone-800 bg-stone-900 px-4 py-2.5 text-xs font-bold text-stone-300 hover:bg-stone-800 hover:text-white transition"
              >
                <Minimize2 className="h-4 w-4" />
                <span>{tText("Quitter (Échap)")}</span>
              </button>
            </div>
          </div>

          {/* Current Resolution Center Stage */}
          {resolutions[currentResIndex] && (() => {
            const currentRes = resolutions[currentResIndex];
            const totalTantiemes = currentRes.pourTantiemes + currentRes.contreTantiemes + currentRes.abstentionTantiemes;
            const pctPour = totalTantiemes > 0 ? Math.round((currentRes.pourTantiemes / totalTantiemes) * 100) : 0;
            const pctContre = totalTantiemes > 0 ? Math.round((currentRes.contreTantiemes / totalTantiemes) * 100) : 0;

            return (
              <div className="my-8 max-w-5xl mx-auto w-full space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white font-black text-sm">
                      {currentRes.numero}
                    </span>
                    <span className="text-sm font-mono text-stone-400 uppercase tracking-widest">
                      {tText("Résolution")} {currentResIndex + 1} {tText("sur")} {resolutions.length}
                    </span>
                  </div>
                  <span className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-1 text-xs font-mono font-bold text-brand">
                    {currentRes.majoriteRequise}
                  </span>
                </div>

                <div className="space-y-3">
                  <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-snug">
                    {currentRes.titre}
                  </h2>
                  <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-4xl">
                    {currentRes.description}
                  </p>
                </div>

                {/* Big Visual Voting Gauge */}
                <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-6 space-y-5 shadow-2xl">
                  <div className="grid gap-4 sm:grid-cols-3 text-center">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-4">
                      <span className="block text-xs font-bold uppercase tracking-wider text-emerald-400">
                        {tText("VOTES POUR")}
                      </span>
                      <span className="mt-1 block font-mono text-3xl sm:text-4xl font-black text-emerald-400">
                        {currentRes.pourTantiemes} <span className="text-lg">({pctPour}%)</span>
                      </span>
                      <span className="text-xs text-stone-400">{currentRes.pourVotes} {tText("copropriétaire(s)")}</span>
                    </div>

                    <div className="rounded-xl border border-red-500/30 bg-red-950/40 p-4">
                      <span className="block text-xs font-bold uppercase tracking-wider text-red-400">
                        {tText("VOTES CONTRE")}
                      </span>
                      <span className="mt-1 block font-mono text-3xl sm:text-4xl font-black text-red-400">
                        {currentRes.contreTantiemes} <span className="text-lg">({pctContre}%)</span>
                      </span>
                      <span className="text-xs text-stone-400">{currentRes.contreVotes} {tText("copropriétaire(s)")}</span>
                    </div>

                    <div className="rounded-xl border border-stone-700 bg-stone-900 p-4">
                      <span className="block text-xs font-bold uppercase tracking-wider text-stone-400">
                        {tText("ABSTENTION")}
                      </span>
                      <span className="mt-1 block font-mono text-3xl sm:text-4xl font-black text-stone-300">
                        {currentRes.abstentionTantiemes}
                      </span>
                      <span className="text-xs text-stone-400">{currentRes.abstentionVotes} {tText("copropriétaire(s)")}</span>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="h-5 w-full overflow-hidden rounded-full bg-stone-800 flex shadow-inner">
                    <div style={{ width: `${pctPour}%` }} className="bg-emerald-500 transition-all duration-300" />
                    <div style={{ width: `${pctContre}%` }} className="bg-red-500 transition-all duration-300" />
                  </div>

                  {/* Direct Voting Buttons for the Presiding Bureau */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-800 pt-4">
                    <span className="text-xs text-stone-400 font-mono">
                      {tText("Comptabiliser un vote en direct (+{voteTantiemes} tantièmes) :")}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleVote(currentRes.id, "pour", voteTantiemes)}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition"
                      >
                        <ThumbsUp className="h-4 w-4" />
                        {tText("+ POUR")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVote(currentRes.id, "contre", voteTantiemes)}
                        className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
                      >
                        <ThumbsDown className="h-4 w-4" />
                        {tText("+ CONTRE")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVote(currentRes.id, "abstention", voteTantiemes)}
                        className="inline-flex items-center gap-2 rounded-xl bg-stone-700 px-4 py-2 text-xs font-bold text-white hover:bg-stone-600 transition"
                      >
                        <Hourglass className="h-4 w-4" />
                        {tText("+ ABSTENTION")}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Resolution Carousel Controls */}
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={currentResIndex === 0}
                    onClick={() => setCurrentResIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex items-center gap-2 rounded-xl border border-stone-800 bg-stone-900 px-4 py-2.5 text-xs font-bold text-stone-300 hover:bg-stone-800 disabled:opacity-40 transition"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>{tText("Résolution Précédente")}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {resolutions.map((r, i) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setCurrentResIndex(i)}
                        className={`h-2.5 rounded-full transition-all ${
                          i === currentResIndex ? "w-8 bg-brand" : "w-2.5 bg-stone-700 hover:bg-stone-500"
                        }`}
                        title={`Résolution ${i + 1}`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={currentResIndex === resolutions.length - 1}
                    onClick={() => setCurrentResIndex((prev) => Math.min(resolutions.length - 1, prev + 1))}
                    className="inline-flex items-center gap-2 rounded-xl border border-stone-800 bg-stone-900 px-4 py-2.5 text-xs font-bold text-stone-300 hover:bg-stone-800 disabled:opacity-40 transition"
                  >
                    <span>{tText("Résolution Suivante")}</span>
                    <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Bottom Bar Info */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-800 pt-4 text-xs text-stone-400 font-mono">
            <div>
              <span>Séance présidée par : </span>
              <strong className="text-white">{activeSession?.presidentsSeance}</strong>
            </div>
            <div>
              <span>Secrétariat : </span>
              <strong className="text-white">{activeSession?.secretaire}</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

