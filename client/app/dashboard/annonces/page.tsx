"use client";

import { useI18n } from "@/lib/i18n";
import { Pin, Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  createAlerte,
  createAnnonce,
  deleteAlerte,
  deleteAnnonce,
  getAnnonces,
  renvoyerAlerte,
  renvoyerAnnonce,
  updateAlerte,
  updateAnnonce,
  type Alerte,
  type Annonce,
  type AnnoncesData,
} from "@/lib/annonces-api";
import { getMonEspace } from "@/lib/residences-api";
import { ModalActions, SelectField, formText, useSubmit } from "../forms";
import { useCanEditRecord } from "../permissions";
import { Publications } from "./Publications";
import { useSession } from "../session";
import {
  ActionGroup,
  ConfirmModal,
  DataTable,
  ExportPeriodToolbar,
  SearchInput,
  FacetFilter,
  Field,
  FormError,
  Modal,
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
} from "../ui";
import { SkeletonGenericPage } from "../skeletons";

type TabId = "annonces" | "alertes" | "publications";

export default function AnnoncesPage() {
  usePreloadBatiments();
  const { tText } = useI18n();
  const notify = useToast();
  const [data, setData] = useState<AnnoncesData | null>(null);
  const canEdit = useCanEditRecord();
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<TabId>("annonces");

  // Annonces states
  const [addingAnnonce, setAddingAnnonce] = useState(false);
  const [editingAnnonce, setEditingAnnonce] = useState<Annonce | null>(null);
  const [deletingAnnonce, setDeletingAnnonce] = useState<Annonce | null>(null);

  // Alertes states
  const [addingAlerte, setAddingAlerte] = useState(false);
  const [editingAlerte, setEditingAlerte] = useState<Alerte | null>(null);
  const [deletingAlerte, setDeletingAlerte] = useState<Alerte | null>(null);

  const [queryAnnonces, setQueryAnnonces] = useState("");
  const [queryAlertes, setQueryAlertes] = useState("");
  const [filterAlertes, setFilterAlertes] = useState<"all" | "critique" | "attention" | "info">("all");

  const [startDate, setStartDate] = useState(() => periodRange("year").start);
  const [endDate, setEndDate] = useState(() => periodRange("year").end);

  useEffect(() => {
    let active = true;
    getAnnonces()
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
    return <SkeletonGenericPage titleWidth="w-56" tableColumns={4} />;
  }

  const annonces = data?.annonces ?? [];
  const alertes = data?.alertes ?? [];

  const tabs: TabItem<TabId>[] = [
    { id: "annonces", label: "Annonces publiées", count: annonces.length },
    { id: "alertes", label: "Alertes d'urgence", count: alertes.length },
    { id: "publications", label: "Publications des résidents" },
  ];

  async function handleRenvoyer(a: Annonce) {
    try {
      await renvoyerAnnonce(a.id);
      notify(`Annonce « ${a.titre} » renvoyée aux résidents.`);
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    }
  }

  async function handleRenvoyerAlerte(a: Alerte) {
    try {
      await renvoyerAlerte(a.id);
      notify(`Alerte « ${a.titre} » renvoyée en priorité aux résidents.`);
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    }
  }

  const needleAnn = queryAnnonces.trim().toLowerCase();
  const filteredAnnonces = annonces.filter((a) => {
    if (!needleAnn) return true;
    return [a.titre, a.contenu, a.audience, ...(a.canaux || [])].some((v) => v.toLowerCase().includes(needleAnn));
  });

  const needleAl = queryAlertes.trim().toLowerCase();
  const filteredAlertes = alertes.filter((a) => {
    if (filterAlertes !== "all" && a.niveau !== filterAlertes) return false;
    if (!needleAl) return true;
    return [a.titre, a.detail, a.audience || ""].some((v) => v.toLowerCase().includes(needleAl));
  });

  function handleExportCsv() {
    if (tab === "annonces") {
      const rows = filteredAnnonces.filter((a) => inPeriod(a.date, startDate, endDate)).map((a) => ({
        Titre: a.titre,
        Contenu: a.contenu,
        Audience: a.audience,
        "Canaux de diffusion": (a.canaux || []).join(", "),
        Date: a.date,
        Épinglée: a.epinglee ? "Oui" : "Non",
      }));
      notify(downloadCsv(rows, `annonces-${startDate}_${endDate}.csv`) ? "Export CSV des annonces généré." : NOTHING_TO_EXPORT);
    } else {
      const rows = filteredAlertes.filter((a) => inPeriod(a.date, startDate, endDate)).map((a) => ({
        Titre: a.titre,
        Niveau: a.niveau,
        Détail: a.detail,
        Audience: a.audience || "Tous les résidents",
        Date: a.date,
      }));
      notify(downloadCsv(rows, `alertes-urgence-${startDate}_${endDate}.csv`) ? "Export CSV des alertes d'urgence généré." : NOTHING_TO_EXPORT);
    }
  }

  const annonceColumns: Column<Annonce>[] = [
    {
      header: "Titre & Contenu",
      cell: (a) => (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-bold text-ink">{a.titre}</span>
            {a.epinglee && (
              <Pill>
                <Pin className="h-3 w-3" aria-hidden />
                {tText("Épinglée")}
              </Pill>
            )}
          </div>
          <p className="line-clamp-2 max-w-xl text-stone-600">{a.contenu}</p>
        </div>
      ),
    },
    {
      header: "Date",
      cell: (a) => (
        <span className="whitespace-nowrap text-stone-600">{a.date}</span>
      ),
    },
    {
      header: "Audience",
      cell: (a) => (
        <span>{tText(a.audience.replace(/bâtiment (?=bâtiment )/i, ""))}</span>
      ),
    },
    {
      header: "Canaux",
      cell: (a) => (
        <span className="flex flex-wrap gap-1">
          {a.canaux.map((c) => (
            <Pill key={c}>{tText(c)}</Pill>
          ))}
        </span>
      ),
    },
    {
      header: "Actions",
      align: "right",
      cell: (a) => !canEdit(a) ? <span className="text-stone-500">—</span> : (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleRenvoyer(a)}
            className={button("secondary", "sm")}
            title={tText("Renvoyer une notification aux résidents")}
          >
            {tText("Renvoyer")}
          </button>
          <ActionGroup
            editLabel="Modifier l'annonce"
            deleteLabel="Supprimer l'annonce"
            onEdit={() => setEditingAnnonce(a)}
            onDelete={() => setDeletingAnnonce(a)}
          />
        </div>
      ),
    },
  ];

  const alerteColumns: Column<Alerte>[] = [
    {
      header: "Alerte",
      cell: (a) => (
        <div>
          <span className="font-semibold text-ink">{a.titre}</span>
          <p className="line-clamp-2 max-w-xl text-stone-600">{a.detail}</p>
        </div>
      ),
    },
    {
      header: "Date",
      cell: (a) => (
        <span className="whitespace-nowrap text-stone-600">{a.date}</span>
      ),
    },
    {
      header: "Audience",
      cell: (a) => (
        <span>{tText((a.audience ?? "").replace(/bâtiment (?=bâtiment )/i, "") || "Tous les résidents")}</span>
      ),
    },
    {
      header: "Gravité",
      cell: (a) => (
        <Pill tone={a.niveau === "critique" ? "danger" : a.niveau === "attention" ? "warning" : "neutral"}>
          {tText(a.niveau === "critique" ? "Haute priorité" : a.niveau === "attention" ? "Attention" : "Information")}
        </Pill>
      ),
    },
    {
      header: "Actions",
      align: "right",
      cell: (a) => !canEdit(a) ? <span className="text-stone-500">—</span> : (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleRenvoyerAlerte(a)}
            className={button("secondary", "sm")}
            title={tText("Diffuser à nouveau l'alerte urgente")}
          >
            {tText("Renvoyer")}
          </button>
          <ActionGroup
            editLabel="Modifier l'alerte"
            deleteLabel="Supprimer l'alerte"
            onEdit={() => setEditingAlerte(a)}
            onDelete={() => setDeletingAlerte(a)}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Annonces"
        actions={
          <>
            <button type="button" onClick={() => setAddingAlerte(true)} className={button(tab === "alertes" ? "primary" : "secondary")}>
              {tText("Envoyer une alerte")}
            </button>
            {tab !== "alertes" && (
              <button type="button" onClick={() => setAddingAnnonce(true)} className={button("primary")}>
                <Plus className="h-4 w-4" aria-hidden />
                {tText("Nouvelle annonce")}
              </button>
            )}
          </>
        }
      />

      {error && <FormError error={{ message: error, details: [] }} />}

      {!data && !error ? (
        <div className={`${card} flex items-center justify-center p-16`}>
          <span aria-label="Chargement" className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-accent" />
        </div>
      ) : (
        <>

          <Tabs tabs={tabs} active={tab} onChange={setTab} />

          {tab !== "publications" && <ExportPeriodToolbar
            startDate={startDate}
            endDate={endDate}
            onPeriodChange={(s, e) => {
              setStartDate(s);
              setEndDate(e);
            }}
            onExportCsv={handleExportCsv}
            onPrint={() => window.print()}
          />}

          {tab === "annonces" && (
            <div className="space-y-4">
              <DataTable
                columns={annonceColumns}
                rows={filteredAnnonces}
                rowKey={(a) => a.id}
                toolbar={
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <SearchInput value={queryAnnonces} onChange={setQueryAnnonces} placeholder="Rechercher..." />
                  </div>
                }
                empty={tText("Aucune annonce publiée pour le moment.")}
              />
            </div>
          )}

          {tab === "publications" && <Publications />}

          {tab === "alertes" && (
            <div className="space-y-4">
              <p className="text-sm text-stone-600">{tText("Une alerte sonne tout de suite sur le téléphone des résidents. À garder pour les urgences.")}</p>

              <DataTable
                columns={alerteColumns}
                rows={filteredAlertes}
                rowKey={(a) => a.id}
                toolbar={
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <FacetFilter
                      value={filterAlertes}
                      onChange={setFilterAlertes}
                      options={[
                        { id: "all", label: "Toutes", count: alertes.length },
                        { id: "critique", label: "Critique", count: alertes.filter((a) => a.niveau === "critique").length },
                        { id: "attention", label: "Attention", count: alertes.filter((a) => a.niveau === "attention").length },
                        { id: "info", label: "Info", count: alertes.filter((a) => a.niveau === "info").length },
                      ]}
                    />
                    <SearchInput value={queryAlertes} onChange={setQueryAlertes} placeholder="Rechercher..." />
                  </div>
                }
                empty={tText("Aucune alerte d'urgence enregistrée.")}
              />
            </div>
          )}
        </>
      )}

      {/* Annonce Modals */}
      {addingAnnonce && (
        <NouvelleAnnonceModal
          onClose={() => setAddingAnnonce(false)}
          onCreated={() => {
            setAddingAnnonce(false);
            setVersion((v) => v + 1);
            notify("Annonce publiée avec succès.");
          }}
        />
      )}

      {editingAnnonce && (
        <EditAnnonceModal
          annonce={editingAnnonce}
          onClose={() => setEditingAnnonce(null)}
          onUpdated={() => {
            setEditingAnnonce(null);
            setVersion((v) => v + 1);
            notify("Annonce mise à jour avec succès.");
          }}
        />
      )}

      {deletingAnnonce && (
        <ConfirmModal
          isOpen={true}
          title="Supprimer l'annonce"
          message={`${tText("Êtes-vous sûr de vouloir supprimer l'annonce")} « ${deletingAnnonce.titre} » ?`}
          confirmLabel="Supprimer définitivement"
          onCancel={() => setDeletingAnnonce(null)}
          onConfirm={async () => {
            try {
              await deleteAnnonce(deletingAnnonce.id);
              notify(`Annonce « ${deletingAnnonce.titre} » supprimée.`);
              setDeletingAnnonce(null);
              setVersion((v) => v + 1);
            } catch (err) {
              notify(describeError(err).message);
            }
          }}
        />
      )}

      {/* Alerte Modals */}
      {addingAlerte && (
        <NouvelleAlerteModal
          onClose={() => setAddingAlerte(false)}
          onCreated={() => {
            setAddingAlerte(false);
            setVersion((v) => v + 1);
            notify("Alerte diffusée en priorité avec succès.");
          }}
        />
      )}

      {editingAlerte && (
        <EditAlerteModal
          alerte={editingAlerte}
          onClose={() => setEditingAlerte(null)}
          onUpdated={() => {
            setEditingAlerte(null);
            setVersion((v) => v + 1);
            notify("Alerte mise à jour avec succès.");
          }}
        />
      )}

      {deletingAlerte && (
        <ConfirmModal
          isOpen={true}
          title="Supprimer l'alerte"
          message={`Êtes-vous sûr de vouloir supprimer l'alerte d'urgence « ${deletingAlerte.titre} » ?`}
          confirmLabel="Supprimer définitivement"
          onCancel={() => setDeletingAlerte(null)}
          onConfirm={async () => {
            try {
              await deleteAlerte(deletingAlerte.id);
              notify(`Alerte « ${deletingAlerte.titre} » supprimée.`);
              setDeletingAlerte(null);
              setVersion((v) => v + 1);
            } catch (err) {
              notify(describeError(err).message);
            }
          }}
        />
      )}
    </div>
  );
}

function EditAnnonceModal({
  annonce,
  onClose,
  onUpdated,
}: {
  annonce: Annonce;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { tText } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [titre, setTitre] = useState(annonce.titre);
  const [contenu, setContenu] = useState(annonce.contenu);
  const [epinglee, setEpinglee] = useState(annonce.epinglee);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await updateAnnonce(annonce.id, { titre, contenu, epinglee });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier l'Annonce" description="Mettre à jour les informations de l'annonce" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Titre de l'annonce" value={titre} onChange={(e) => setTitre(e.target.value)} required autoFocus />
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink">{tText("Contenu de l'annonce")}</label>
          <textarea
            value={contenu}
            onChange={(e) => setContenu(e.target.value)}
            required
            rows={4}
            className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm text-ink placeholder:text-stone-400 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>
        <Field label="Audience ciblée" value={tText(annonce.audience)} disabled readOnly />
        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={epinglee}
            onChange={(e) => setEpinglee(e.target.checked)}
            className="rounded border-stone-300 text-accent focus:ring-accent"
          />
          <span>{tText("Épingler en haut de l'application")}</span>
        </label>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}

// Who really receives it: the whole residence or one building. A sub-admin always writes to
// their own building (enforced by the server), so there is nothing to choose.
function AudienceField() {
  const { tText } = useI18n();
  const { account } = useSession();
  const [batiments, setBatiments] = useState<{ id: string; nom: string }[]>([]);
  const canChoose = account.type === "Admin" && account.role === "admin";
  useEffect(() => {
    if (canChoose) getMonEspace().then((e) => setBatiments(e.batiments)).catch(() => {});
  }, [canChoose]);
  if (!canChoose) return null;
  return (
    <SelectField label="Audience ciblée" name="idBatiment" defaultValue="">
      <option value="">{tText("Tous les résidents")}</option>
      {batiments.map((b) => (
        <option key={b.id} value={b.id}>
          {tText("Résidents du bâtiment")} {b.nom}
        </option>
      ))}
    </SelectField>
  );
}

// Read as soon as the page opens, so the list of buildings is ready when a window opens.
function usePreloadBatiments() {
  const { account } = useSession();
  const canChoose = account.type === "Admin" && account.role === "admin";
  useEffect(() => {
    if (canChoose) void getMonEspace().catch(() => {});
  }, [canChoose]);
}

function NouvelleAnnonceModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { tText } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [epinglee, setEpinglee] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await createAnnonce({
        titre: formText(form, "titre"),
        contenu: formText(form, "contenu"),
        idBatiment: formText(form, "idBatiment") || undefined,
        epinglee,
      });
      onCreated();
    });
  }

  return (
    <Modal title="Nouvelle Annonce" description="Diffuser un message aux résidents de la copropriété" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Titre de l'annonce" name="titre" required placeholder="Ex: Travaux d'ascenseur" autoFocus />
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink">{tText("Contenu de l'annonce")}</label>
          <textarea
            name="contenu"
            required
            rows={4}
            className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm text-ink placeholder:text-stone-400 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            placeholder={tText("Rédigez votre annonce ici...")}
          />
        </div>
        <AudienceField />
        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={epinglee}
            onChange={(e) => setEpinglee(e.target.checked)}
            className="rounded border-stone-300 text-accent focus:ring-accent"
          />
          <span>{tText("Épingler en haut de l'application")}</span>
        </label>
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Publier l'annonce" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function NouvelleAlerteModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { tText } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [niveau, setNiveau] = useState<"critique" | "attention" | "info">("critique");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await createAlerte({
        titre: formText(form, "titre"),
        detail: formText(form, "detail"),
        niveau,
        idBatiment: formText(form, "idBatiment") || undefined,
      });
      onCreated();
    });
  }

  return (
    <Modal
      title="Créer une Alerte d'Urgence"
      description="Diffuser immédiatement une alerte prioritaire avec notification push et bandeau en direct"
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {/* Urgency Level Selector */}
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink">{tText("Niveau d'urgence")}</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "critique" as const, label: "🚨 Critique", desc: "Urgence immédiate (coupure, panne, danger)" },
              { id: "attention" as const, label: "⚠️ Attention", desc: "Perturbation importante" },
              { id: "info" as const, label: "ℹ️ Information", desc: "Consigne générale" },
            ].map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setNiveau(lvl.id)}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-start transition ${
                  niveau === lvl.id
                    ? lvl.id === "critique"
                      ? "border-ink bg-stone-100 text-ink"
                      : lvl.id === "attention"
                      ? "border-ink bg-stone-100 text-ink"
                      : "border-ink bg-stone-100 text-ink"
                    : "border-stone-200 bg-white hover:border-stone-300"
                }`}
              >
                <span className="text-xs font-bold">{tText(lvl.label)}</span>
                <span className="mt-0.5 text-xs text-stone-500 line-clamp-2 leading-tight">{tText(lvl.desc)}</span>
              </button>
            ))}
          </div>
        </div>

        <Field
          label="Titre de l'alerte"
          name="titre"
          required
          placeholder="Ex: Coupure d'eau générale, Fuite de gaz, Panne ascenseur"
          autoFocus
        />

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink">{tText("Détails et consignes pour les résidents")}</label>
          <textarea
            name="detail"
            required
            rows={4}
            className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm text-ink placeholder:text-stone-400 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            placeholder={tText("Expliquez la situation, la conduite à tenir et la durée estimée de résolution...")}
          />
        </div>

        <AudienceField />

        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-ink">
          <p className="font-semibold">{tText("⚡ Diffusion instantanée")}</p>
          <p className="mt-0.5 text-stone-600">
            {tText("Cette alerte sera envoyée en notification push prioritaire sur les téléphones mobiles de tous les résidents et apparaîtra en haut du tableau de bord.")}
          </p>
        </div>

        <FormError error={error} />
        <ModalActions
          submitting={submitting}
          label="Diffuser l'alerte immédiatement"
          onCancel={onClose}
        />
      </form>
    </Modal>
  );
}

function EditAlerteModal({
  alerte,
  onClose,
  onUpdated,
}: {
  alerte: Alerte;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { tText } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [titre, setTitre] = useState(alerte.titre);
  const [detail, setDetail] = useState(alerte.detail);
  const [niveau, setNiveau] = useState<"critique" | "attention" | "info">(alerte.niveau);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await updateAlerte(alerte.id, { titre, detail, niveau });
      onUpdated();
    });
  }

  return (
    <Modal
      title="Modifier l'Alerte"
      description="Mettre à jour les informations et consignes de l'alerte"
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink">{tText("Niveau d'urgence")}</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "critique" as const, label: "🚨 Critique" },
              { id: "attention" as const, label: "⚠️ Attention" },
              { id: "info" as const, label: "ℹ️ Information" },
            ].map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setNiveau(lvl.id)}
                className={`rounded-xl border p-2 text-center text-xs font-bold transition ${
                  niveau === lvl.id
                    ? lvl.id === "critique"
                      ? "border-ink bg-stone-100 text-ink"
                      : lvl.id === "attention"
                      ? "border-ink bg-stone-100 text-ink"
                      : "border-ink bg-stone-100 text-ink"
                    : "border-stone-200 bg-white hover:border-stone-300"
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>
        </div>

        <Field
          label="Titre de l'alerte"
          value={titre}
          onChange={(e) => setTitre(e.target.value)}
          required
          autoFocus
        />

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-ink">{tText("Détails et consignes")}</label>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            required
            rows={4}
            className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm text-ink placeholder:text-stone-400 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        <Field label="Audience ciblée" value={tText(alerte.audience || "Tous les résidents")} disabled readOnly />

        <FormError error={error} />
        <ModalActions
          submitting={submitting}
          label="Enregistrer les modifications"
          onCancel={onClose}
        />
      </form>
    </Modal>
  );
}
