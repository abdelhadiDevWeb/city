"use client";

import { useI18n } from "@/lib/i18n";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Paperclip,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Lock,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  ACCEPTED_FILES,
  createDocument,
  deleteDocument,
  downloadDocumentFile,
  getDocuments,
  updateDocument,
  uploadDocumentFile,
  type AttachedFile,
  type Contrat,
  type DocumentResidence,
  type DocumentsData,
} from "@/lib/documents-api";
import { formatDZD } from "@/lib/format";
import { ModalActions, SelectField, formText, useSubmit } from "../forms";
import {
  ActionGroup,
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
import { SkeletonGenericPage } from "../skeletons";
import { ReadOnlyNotice, useCanManageResidence } from "../permissions";

type TabId = "contrats" | "documents";

const CONTRAT_TONE: Record<Contrat["statut"], Tone> = {
  Actif: "success",
  "Expire bientôt": "warning",
  Expiré: "danger",
};

// Contract dates are stored as DD/MM/YYYY; date inputs work with YYYY-MM-DD.
const frenchDate = (iso: string) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
function isoDate(value?: string): string {
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value ?? "");
  if (fr) return `${fr[3]}-${fr[2]!.padStart(2, "0")}-${fr[1]!.padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? value!.slice(0, 10) : "";
}

const DOCUMENT_CATEGORIES = [
  "Règlement de copropriété",
  "Diagnostic Technique",
  "Assurance Immeuble",
  "Bilan Comptable & Audit",
  "Plans d'architecture",
  "Autre",
];

export default function DocumentsPage() {
  const { t, locale, isRTL, tText } = useI18n();
  const notify = useToast();
  const canManage = useCanManageResidence();
  const [data, setData] = useState<DocumentsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<TabId>("contrats");

  // Filters & Period
  const [queryContrats, setQueryContrats] = useState("");
  const [filterContrats, setFilterContrats] = useState<"all" | "actif" | "bientot" | "expire">("all");

  const [queryDocs, setQueryDocs] = useState("");
  const [filterDocs, setFilterDocs] = useState<string>("all");

  const [startDate, setStartDate] = useState(() => periodRange("year").start);
  const [endDate, setEndDate] = useState(() => periodRange("year").end);

  // Creation modals
  const [addingContrat, setAddingContrat] = useState(false);
  const [addingDoc, setAddingDoc] = useState(false);

  // Edit modals
  const [editingContrat, setEditingContrat] = useState<Contrat | null>(null);
  const [editingDoc, setEditingDoc] = useState<DocumentResidence | null>(null);

  // Delete modal
  const [deletingItem, setDeletingItem] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    let active = true;
    getDocuments()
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
    return <SkeletonGenericPage titleWidth="w-64" tableColumns={5} />;
  }

  const contrats = data?.contrats ?? [];
  const documentsResidence = data?.documentsResidence ?? [];

  const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
  const totalBudgetContrats = sum(contrats.filter((c) => c.statut !== "Expiré").map((c) => c.montantAnnuel));
  const contratsActifsCount = contrats.filter((c) => c.statut === "Actif").length;
  const contratsExpireBientotCount = contrats.filter((c) => c.statut === "Expire bientôt" || c.statut === "Expiré").length;

  const needleContrats = queryContrats.trim().toLowerCase();
  const filteredContrats = contrats.filter((c) => {
    if (filterContrats === "actif" && c.statut !== "Actif") return false;
    if (filterContrats === "bientot" && c.statut !== "Expire bientôt") return false;
    if (filterContrats === "expire" && c.statut !== "Expiré") return false;
    if (!needleContrats) return true;
    return [c.objet, c.prestataire, c.debut, c.fin].some((v) => v.toLowerCase().includes(needleContrats));
  });

  const needleDocs = queryDocs.trim().toLowerCase();
  const filteredDocs = documentsResidence.filter((d) => {
    if (filterDocs !== "all" && d.categorie.toLowerCase() !== filterDocs.toLowerCase()) return false;
    if (!needleDocs) return true;
    return [d.nom, d.categorie, d.format].some((v) => v.toLowerCase().includes(needleDocs));
  });

  const tabs: TabItem<TabId>[] = [
    { id: "contrats", label: "Contrats prestataires", icon: FileSignature, count: contrats.length },
    { id: "documents", label: "Coffre-fort & Documents", icon: FolderOpen, count: documentsResidence.length },
  ];

  function handleExportCsv() {
    if (tab === "contrats") {
      const rows = filteredContrats.filter((c) => inPeriod(c.debut, "", endDate) && inPeriod(c.fin, startDate, "")).map((c) => ({
        "Objet du contrat": c.objet,
        Prestataire: c.prestataire,
        "Date début": c.debut,
        "Date fin": c.fin,
        Statut: c.statut,
        "Montant annuel (DZD)": c.montantAnnuel,
      }));
      notify(downloadCsv(rows, `contrats-prestataires-${startDate}_${endDate}.csv`) ? "Export CSV des contrats prestataires généré." : NOTHING_TO_EXPORT);
    } else {
      const rows = filteredDocs.filter((d) => inPeriod(d.ajouteLe, startDate, endDate)).map((d) => ({
        "Nom du document": d.nom,
        Catégorie: d.categorie,
        Format: d.format,
        Taille: d.taille,
        "Ajouté le": d.ajouteLe,
      }));
      notify(downloadCsv(rows, `coffre-fort-documents-${startDate}_${endDate}.csv`) ? "Export CSV du coffre-fort numérique généré." : NOTHING_TO_EXPORT);
    }
  }

  async function handleDownload(id: string, nom: string, fichier: AttachedFile) {
    if (!fichier) {
      notify(canManage ? `Aucun fichier joint à « ${nom} ». Utilisez « Joindre » pour en ajouter un.` : `Aucun fichier joint à « ${nom} ».`);
      return;
    }
    try {
      await downloadDocumentFile(id, fichier.nom);
    } catch (err) {
      notify(describeError(err).message);
    }
  }

  async function handleAttach(id: string, nom: string, file: File) {
    try {
      await uploadDocumentFile(id, file);
      notify(`Fichier joint à « ${nom} ».`);
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    }
  }

  // Hidden file input behind a button; one per row.
  function AttachButton({ id, nom, hasFile }: { id: string; nom: string; hasFile: boolean }) {
    if (!canManage) return null;
    return (
      <label className={`${button("secondary", "sm")} cursor-pointer`} title={tText(hasFile ? "Remplacer le fichier" : "Joindre un fichier (PDF, image, Word, Excel — 10 Mo max)")}>
        <Paperclip className="h-3.5 w-3.5" aria-hidden />
        {tText(hasFile ? "Remplacer" : "Joindre")}
        <input
          type="file"
          accept={ACCEPTED_FILES}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void handleAttach(id, nom, file);
          }}
        />
      </label>
    );
  }

  const contratColumns: Column<Contrat>[] = [
    {
      header: "Objet du contrat",
      cell: (c) => (
        <span className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-brand">
            <FileSignature className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="font-semibold text-ink">{c.objet}</span>
        </span>
      ),
    },
    { header: "Prestataire", cell: (c) => <span className="font-medium text-stone-700">{c.prestataire}</span> },
    { header: "Date Début", cell: (c) => <span className="text-stone-500">{c.debut}</span> },
    { header: "Date Fin", cell: (c) => <span className="text-stone-500">{c.fin}</span> },
    { header: "Statut", cell: (c) => <Pill tone={CONTRAT_TONE[c.statut]}>{c.statut}</Pill> },
    { header: "Montant annuel", align: "right", cell: (c) => <Mono strong>{formatDZD(c.montantAnnuel)}</Mono> },
    {
      header: "Action",
      align: "right",
      cell: (c) => !canManage ? <span className="text-xs text-stone-400">—</span> : (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleDownload(c.id, c.objet, c.fichier)}
            disabled={!c.fichier}
            title={c.fichier ? `${c.fichier.nom}` : tText("Aucun fichier joint")}
            className={button("secondary", "sm")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            {tText("Consulter")}
          </button>
          <AttachButton id={c.id} nom={c.objet} hasFile={!!c.fichier} />
          <ActionGroup
            onEdit={() => setEditingContrat(c)}
            onDelete={() => setDeletingItem({ id: c.id, name: `le contrat « ${c.objet} »` })}
          />
        </div>
      ),
    },
  ];

  const documentColumns: Column<DocumentResidence>[] = [
    {
      header: "Document",
      cell: (d) => (
        <span className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-brand">
            <FileText className="h-4 w-4" aria-hidden />
          </span>
          <span className="font-semibold text-ink">{d.nom}</span>
        </span>
      ),
    },
    { header: "Catégorie", cell: (d) => <Pill>{d.categorie}</Pill> },
    { header: "Format", cell: (d) => <Mono>{d.format}</Mono> },
    { header: "Taille", cell: (d) => <span className="text-stone-500">{d.taille}</span> },
    { header: "Ajouté le", cell: (d) => <span className="text-stone-500">{d.ajouteLe}</span> },
    {
      header: "Action",
      align: "right",
      cell: (d) => !canManage ? <span className="text-xs text-stone-400">—</span> : (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleDownload(d.id, d.nom, d.fichier)}
            disabled={!d.fichier}
            title={d.fichier ? d.fichier.nom : tText("Aucun fichier joint")}
            className={button("secondary", "sm")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            {tText("Télécharger")}
          </button>
          <AttachButton id={d.id} nom={d.nom} hasFile={!!d.fichier} />
          <ActionGroup
            onEdit={() => setEditingDoc(d)}
            onDelete={() => setDeletingItem({ id: d.id, name: `le document « ${d.nom} »` })}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={FolderOpen}
        title={t.documents.title}
        subtitle={t.documents.subtitle}
        actions={!canManage ? undefined : 
          tab === "contrats" ? (
            <button
              type="button"
              onClick={() => setAddingContrat(true)}
              className={button("primary")}
            >
              <Plus className="h-4 w-4" aria-hidden />
              {tText("Nouveau Contrat Prestataire")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAddingDoc(true)}
              className={button("primary")}
            >
              <Plus className="h-4 w-4" aria-hidden />
              {tText("Déposer Document Résidence")}
            </button>
          )
        }
      />
      {!canManage && <ReadOnlyNotice />}

      {error && <FormError error={{ message: error, details: [] }} />}

      {!data && !error ? (
        <div className={`${card} flex items-center justify-center p-16`}>
          <span aria-label="Chargement" className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-brand" />
        </div>
      ) : (
        <>
          {/* Executive Document & Vault KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Contrats Actifs")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <FileSignature className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">
                {contratsActifsCount} / {contrats.length}
              </p>
              <p className="mt-1 text-xs text-stone-500">{tText("Contrats prestataires en vigueur")}</p>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Budget Annuel Engagé")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-brand">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{formatDZD(totalBudgetContrats)}</p>
              <p className="mt-1 text-xs text-stone-500">{tText("Engagements contractuels annuels")}</p>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Échéances & Renouvellements")}</span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${contratsExpireBientotCount > 0 ? "bg-amber-50 text-amber-600" : "bg-stone-100 text-stone-600"}`}>
                  <AlertTriangle className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{contratsExpireBientotCount}</p>
              <p className="mt-1 text-xs text-stone-500">{tText("Contrat(s) expirant sous 60 jours ou échus")}</p>
            </div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-stone-500">
                <span>{tText("Coffre-fort Numérique")}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Lock className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{documentsResidence.length} {tText("Pièces")}</p>
              <p className="mt-1 text-xs text-stone-500">{tText("Archives officielles certifiées conformes")}</p>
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
            title={tText("Période des Contrats")}
          />

          <Tabs tabs={tabs} active={tab} onChange={setTab} />

          {tab === "contrats" && (
            <DataTable
              columns={contratColumns}
              rows={filteredContrats}
              rowKey={(c) => c.id}
              toolbar={
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <FacetFilter
                    value={filterContrats}
                    onChange={setFilterContrats}
                    options={[
                      { id: "all", label: "Tous les contrats", count: contrats.length },
                      { id: "actif", label: "Actifs", count: contratsActifsCount },
                      { id: "bientot", label: "Expire bientôt", count: contrats.filter((c) => c.statut === "Expire bientôt").length },
                      { id: "expire", label: "Expirés", count: contrats.filter((c) => c.statut === "Expiré").length },
                    ]}
                  />
                  <div className="relative min-w-[240px]">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
                    <input
                      type="text"
                      value={queryContrats}
                      onChange={(e) => setQueryContrats(e.target.value)}
                      placeholder={tText("Rechercher contrat, prestataire...")}
                      className="w-full rounded-xl border border-stone-200 bg-white py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-brand"
                    />
                  </div>
                </div>
              }
              empty={tText("Aucun contrat de prestataire ne correspond aux critères sélectionnés.")}
            />
          )}

          {tab === "documents" && (
            <DataTable
              columns={documentColumns}
              rows={filteredDocs}
              rowKey={(d) => d.id}
              toolbar={
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <FacetFilter
                    value={filterDocs}
                    onChange={setFilterDocs}
                    options={[
                      { id: "all", label: "Tous les documents", count: documentsResidence.length },
                      { id: "règlement", label: "Règlements", count: documentsResidence.filter((d) => d.categorie.toLowerCase().includes("règlement")).length },
                      { id: "technique", label: "Technique", count: documentsResidence.filter((d) => d.categorie.toLowerCase().includes("technique")).length },
                    ]}
                  />
                  <div className="relative min-w-[240px]">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
                    <input
                      type="text"
                      value={queryDocs}
                      onChange={(e) => setQueryDocs(e.target.value)}
                      placeholder={tText("Rechercher document, catégorie...")}
                      className="w-full rounded-xl border border-stone-200 bg-white py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-brand"
                    />
                  </div>
                </div>
              }
              empty={tText("Aucun document officiel ne correspond aux critères sélectionnés.")}
            />
          )}
        </>
      )}

      {/* Modal: Nouveau Contrat */}
      {addingContrat && (
        <NouveauContratModal
          onClose={() => setAddingContrat(false)}
          onCreated={() => {
            setAddingContrat(false);
            setVersion((v) => v + 1);
            notify("Nouveau contrat prestataire enregistré avec succès.");
          }}
        />
      )}

      {/* Modal: Déposer Document */}
      {addingDoc && (
        <NouveauDocumentModal
          onClose={() => setAddingDoc(false)}
          onCreated={() => {
            setAddingDoc(false);
            setVersion((v) => v + 1);
            notify("Document de la résidence ajouté avec succès.");
          }}
        />
      )}

      {/* Modal: Modification Contrat */}
      {editingContrat && (
        <EditContratModal
          contrat={editingContrat}
          onClose={() => setEditingContrat(null)}
          onUpdated={() => {
            setEditingContrat(null);
            setVersion((v) => v + 1);
            notify("Contrat mis à jour avec succès.");
          }}
        />
      )}

      {/* Modal: Modification Document */}
      {editingDoc && (
        <EditDocumentModal
          document={editingDoc}
          onClose={() => setEditingDoc(null)}
          onUpdated={() => {
            setEditingDoc(null);
            setVersion((v) => v + 1);
            notify("Document mis à jour avec succès.");
          }}
        />
      )}

      {/* Modal: Suppression */}
      <ConfirmModal
        open={Boolean(deletingItem)}
        title="Confirmer la suppression"
        message={`Êtes-vous certain de vouloir supprimer ${deletingItem?.name} ? Cette action est irréversible.`}
        confirmLabel="Supprimer définitivement"
        onConfirm={async () => {
          if (!deletingItem) return;
          try {
            await deleteDocument(deletingItem.id);
            setDeletingItem(null);
            setVersion((v) => v + 1);
            notify("Élément supprimé avec succès.");
          } catch (err) {
            notify(describeError(err).message);
          }
        }}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}

function NouveauContratModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { submitting, error, run } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const objet = formText(form, "objet");
    const prestataire = formText(form, "prestataire");
    const montantAnnuel = Number(form.get("montantAnnuel") ?? 0);
    const debut = frenchDate(formText(form, "debut"));
    const fin = frenchDate(formText(form, "fin"));

    void run(async () => {
      await createDocument({
        typeDoc: "contrat",
        nom: objet,
        objet,
        prestataire,
        montantAnnuel,
        debut,
        fin,
        categorie: "Contrat",
      });
      onCreated();
    });
  }

  return (
    <Modal
      title="Nouveau Contrat Prestataire"
      description="Enregistrement d'un contrat de maintenance ou de service pour la résidence"
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Objet du contrat"
          name="objet"
          required
          placeholder="Ex: Maintenance ascenseurs Schindler & Otis"
          autoFocus
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Nom du prestataire / Entreprise"
            name="prestataire"
            required
            placeholder="Ex: Otis Algérie SARL"
          />
          <Field
            label="Montant annuel (DZD)"
            name="montantAnnuel"
            type="number"
            placeholder="Ex: 180000"
            min={0}
            step="any"
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Date de prise d'effet (Début)"
            name="debut"
            type="date"
            required
          />
          <Field
            label="Date d'échéance (Fin)"
            name="fin"
            type="date"
            required
          />
        </div>

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer le contrat" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function NouveauDocumentModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { submitting, error, run } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nom = formText(form, "nom");
    const categorie = formText(form, "categorie") || "Règlement";
    const fichier = form.get("fichier") as File;

    void run(async () => {
      const { id } = await createDocument({ typeDoc: "document", nom, categorie });
      try {
        await uploadDocumentFile(id, fichier);
      } catch (err) {
        // No empty entry left behind when the file is refused.
        await deleteDocument(id).catch(() => {});
        throw err;
      }
      onCreated();
    });
  }

  return (
    <Modal
      title="Déposer un Document de la Résidence"
      description="Archivage des règlements de copropriété, diagnostics et bilans"
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Titre / Nom du document"
          name="nom"
          required
          placeholder="Ex: Règlement intérieur 2025"
          autoFocus
        />

        <SelectField label="Catégorie du document" name="categorie" defaultValue="Règlement">
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </SelectField>

        <Field label="Fichier" name="fichier" type="file" accept={ACCEPTED_FILES} required hint="PDF, image, Word ou Excel, 10 Mo maximum." />

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Déposer le document" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditContratModal({
  contrat,
  onClose,
  onUpdated,
}: {
  contrat: Contrat;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { submitting, error, run } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await updateDocument(contrat.id, {
        objet: formText(form, "objet"),
        prestataire: formText(form, "prestataire"),
        montantAnnuel: Number(form.get("montantAnnuel") ?? 0),
        debut: frenchDate(formText(form, "debut")) || undefined,
        fin: frenchDate(formText(form, "fin")) || undefined,
      });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier le contrat" description={`Mise à jour des clauses du contrat ${contrat.objet}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Objet du contrat" name="objet" defaultValue={contrat.objet} required autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prestataire" name="prestataire" defaultValue={contrat.prestataire} required />
          <Field label="Montant annuel (DZD)" name="montantAnnuel" type="number" step={0.01} defaultValue={contrat.montantAnnuel} required />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date début" name="debut" type="date" defaultValue={isoDate(contrat.debut)} />
          <Field label="Date fin" name="fin" type="date" defaultValue={isoDate(contrat.fin)} />
        </div>

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditDocumentModal({
  document,
  onClose,
  onUpdated,
}: {
  document: DocumentResidence;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { submitting, error, run } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await updateDocument(document.id, {
        nom: formText(form, "nom"),
        categorie: formText(form, "categorie"),
      });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier le document" description={`Mise à jour de « ${document.nom} »`} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Titre / Nom du document" name="nom" defaultValue={document.nom} required autoFocus />
        <SelectField label="Catégorie" name="categorie" defaultValue={document.categorie}>
          {!DOCUMENT_CATEGORIES.includes(document.categorie) && <option value={document.categorie}>{document.categorie}</option>}
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </SelectField>

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}
