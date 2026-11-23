"use client";

import { Building2, Check, CheckCircle2, Copy, CreditCard, KeyRound, Mail, Phone, Search, UserPlus, Users } from "lucide-react";
import { encaisserCharge, getFinances, type Impaye } from "@/lib/finances-api";
import { formatDZD } from "@/lib/format";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createResident,
  deleteResident,
  etageLabel,
  resetResidentPassword,
  getMonEspace,
  getResidence,
  listResidences,
  type ResidenceDetails,
  type ResidenceSummary,
  listResidents,
  updateResident,
  type BatimentDetail,
  type MonEspace,
  type Resident,
} from "@/lib/residences-api";
import { ModalActions, SelectField, formText, useSubmit } from "../forms";
import { useSession } from "../session";
import { useI18n } from "@/lib/i18n";
import {
  ActionGroup,
  Avatar,
  Breadcrumbs,
  ConfirmModal,
  DataTable,
  ExportPeriodToolbar,
  FacetFilter,
  Field,
  FormError,
  Modal,
  Mono,
  PageHeader,
  PasswordGeneratorInput,
  Pill,
  button,
  card,
  describeError,
  downloadCsv,
  useToast,
  type Column,
} from "../ui";
import { SkeletonResidentsPage } from "../skeletons";

const fullName = (p: { prenom: string; nom: string }) => `${p.prenom} ${p.nom}`;

export default function ResidentsPage() {
  const { t, tText, locale, isRTL, formatCurrency } = useI18n();
  const notify = useToast();
  const { account } = useSession();
  const isSuperAdmin = account.type === "SuperAdmin";
  const isSubAdmin = account.type === "Admin" && account.role === "sub_admin";
  const [residencesList, setResidencesList] = useState<ResidenceSummary[]>([]);
  const [selectedResidenceId, setSelectedResidenceId] = useState<string>("all");
  const [superAdminBatiments, setSuperAdminBatiments] = useState<BatimentDetail[]>([]);
  const [impayesMap, setImpayesMap] = useState<Map<string, Impaye>>(new Map());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [espace, setEspace] = useState<MonEspace | null>(null);
  const [residents, setResidents] = useState<Resident[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [deletingResident, setDeletingResident] = useState<Resident | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{ resident: Resident; password: string } | null>(null);
  const [resettingResident, setResettingResident] = useState<Resident | null>(null);
  const [query, setQuery] = useState("");
  const [statutFilter, setStatutFilter] = useState<"all" | "paye" | "impaye">("all");
  const closeModal = useCallback(() => setAdding(false), []);

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const [startDate, setStartDate] = useState(`${now.getFullYear()}-01-01`);
  const [endDate, setEndDate] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);

  useEffect(() => {
    let active = true;
    const reqs: Promise<unknown>[] = [
      isSuperAdmin ? Promise.resolve(null) : getMonEspace(),
      listResidents(isSuperAdmin && selectedResidenceId !== "all" ? selectedResidenceId : undefined),
      getFinances().catch(() => null),
    ];
    if (isSuperAdmin) {
      reqs.push(listResidences());
    }
    Promise.all(reqs)
      .then(([e, r, fin, resList]) => {
        if (!active) return;
        if (e) setEspace(e as MonEspace);
        if (fin) {
          const map = new Map<string, Impaye>();
          for (const imp of (fin as { impayes: Impaye[] }).impayes ?? []) {
            if (imp.telephone) map.set(imp.telephone, imp);
            if (imp.resident) map.set(imp.resident.trim().toLowerCase(), imp);
          }
          setImpayesMap(map);
        }
        if (resList) {
          setResidencesList(resList as ResidenceSummary[]);
        }
        setResidents(r as Resident[]);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(describeError(err).message);
      });
    return () => {
      active = false;
    };
  }, [version, isSuperAdmin, selectedResidenceId]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    const targetId = selectedResidenceId !== "all" ? selectedResidenceId : residencesList[0]?.id;
    if (targetId) {
      getResidence(targetId)
        .then((res) => {
          setSuperAdminBatiments(res.batiments);
        })
        .catch(() => {});
    }
  }, [isSuperAdmin, selectedResidenceId, residencesList]);

  async function handleValiderPaiement(r: Resident, impaye: Impaye) {
    try {
      setBusyId(r.id);
      await encaisserCharge(impaye.id);
      notify(`Paiement de ${formatDZD(impaye.totalDu)} validé pour ${fullName(r)} — accès débloqué.`);
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    } finally {
      setBusyId(null);
    }
  }

  const totalCount = residents?.length ?? 0;
  const impayesCount = (residents ?? []).filter(
    (r) => impayesMap.has(r.telephone) || impayesMap.has(fullName(r).trim().toLowerCase()),
  ).length;
  const payesCount = totalCount - impayesCount;

  const needle = query.trim().toLowerCase();
  const rows = (residents ?? []).filter((r) => {
    const isImpaye = impayesMap.has(r.telephone) || impayesMap.has(fullName(r).trim().toLowerCase());
    if (statutFilter === "paye" && isImpaye) return false;
    if (statutFilter === "impaye" && !isImpaye) return false;
    if (!needle) return true;
    return [fullName(r), r.email, r.nin ?? "", r.telephone, r.batiment?.nom ?? "", r.appartement?.nom ?? ""].some((v) =>
      v.toLowerCase().includes(needle),
    );
  });

  const columns: Column<Resident>[] = [
    {
      header: "Résident",
      cell: (r) => (
        <span className="flex items-center gap-3">
          <Avatar name={fullName(r)} />
          <span>
            <span className="block font-semibold text-ink">{fullName(r)}</span>
            <span className="block text-xs text-stone-500">{r.email}</span>
          </span>
        </span>
      ),
    },
    { header: "NIN", cell: (r) => r.nin ? <Mono>{r.nin}</Mono> : <span className="text-stone-400">—</span> },
    { header: "Téléphone", cell: (r) => <Mono>{r.telephone}</Mono> },
    { header: "Bâtiment", cell: (r) => (r.batiment ? <span className="font-semibold text-ink">{r.batiment.nom}</span> : "—") },
    {
      header: "Appartement",
      cell: (r) =>
        r.appartement ? (
          <span>
            <span className="block font-semibold text-ink">{r.appartement.nom}</span>
            <span className="block text-xs text-stone-500">{etageLabel(r.appartement.etage)}</span>
          </span>
        ) : (
          "—"
        ),
    },
    {
      header: "Cotisations & Charges",
      cell: (r) => {
        const impaye = impayesMap.get(r.telephone) ?? impayesMap.get(fullName(r).trim().toLowerCase());
        const isBusy = busyId === r.id;
        if (!impaye) {
          return <Pill tone="success">{tText("À jour (Payé)")}</Pill>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone="danger">{tText("Impayé")} ({formatCurrency(impaye.totalDu)})</Pill>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleValiderPaiement(r, impaye)}
              className={button("primary", "sm")}
              title={tText("Valider la réception de la cotisation et débloquer l'accès")}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              {isBusy ? "..." : tText("Valider")}
            </button>
          </div>
        );
      },
    },
    { header: "Statut", cell: () => <Pill tone="dark">{tText("Propriétaire")}</Pill> },
    { header: "Ajouté le", cell: (r) => <span className="text-stone-500">{new Date(r.createdAt).toLocaleDateString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-US" : "fr-FR")}</span> },
    {
      header: "Actions",
      align: "right",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <a href={`tel:${r.telephone}`} title={`${tText("Appeler")} ${fullName(r)}`} className={button("secondary", "sm")}>
            <Phone className="h-3.5 w-3.5" aria-hidden />
            {tText("Appeler")}
          </a>
          <a href={`mailto:${r.email}`} title={`${tText("Email")} ${fullName(r)}`} className={button("secondary", "sm")}>
            <Mail className="h-3.5 w-3.5" aria-hidden />
            {tText("Email")}
          </a>
          <button
            type="button"
            title={tText("Réinitialiser le mot de passe")}
            aria-label={`${tText("Réinitialiser le mot de passe")} ${fullName(r)}`}
            onClick={() => setResettingResident(r)}
            className={button("secondary", "sm")}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden />
          </button>
          <ActionGroup
            editLabel="Modifier résident"
            deleteLabel="Supprimer résident"
            onEdit={() => setEditingResident(r)}
            onDelete={() => setDeletingResident(r)}
          />
        </div>
      ),
    },
  ];

  if (!residents && !error) {
    return <SkeletonResidentsPage />;
  }

  const canAdd = isSuperAdmin
    ? residencesList.length > 0 && superAdminBatiments.length > 0
    : !!espace?.residence && espace.batiments.length > 0;

  const currentResidenceNom = isSuperAdmin
    ? residencesList.find((r) => r.id === selectedResidenceId)?.nom ?? residencesList[0]?.nom ?? "Plateforme"
    : espace?.residence?.nom ?? "";

  const availableBatiments = isSuperAdmin ? superAdminBatiments : espace?.batiments ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        title={t.residents.title}
        subtitle={
          isSuperAdmin
            ? tText("Gestion globale des résidents et propriétaires de toutes les résidences.")
            : espace?.residence
            ? `${isSubAdmin ? `${tText("Bâtiment")} ${espace.batiments[0]?.nom ?? ""} · ` : ""}${espace.residence.nom} — ${tText("gestion des propriétaires et logements.")}`
            : tText("Gestion des propriétaires et de leurs appartements.")
        }
        actions={
          <button type="button" disabled={!canAdd} onClick={() => setAdding(true)} className={button("primary")}>
            <UserPlus className="h-4 w-4" aria-hidden />
            {t.residents.ajouterResident}
          </button>
        }
      />

      {error && <FormError error={{ message: error, details: [] }} />}

      {residents === null && !error ? (
        <div className={`${card} flex items-center justify-center p-16`}>
          <span aria-label="Chargement" className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-brand" />
        </div>
      ) : espace && !canAdd ? (
        <section className={`${card} flex flex-col items-center p-12 text-center`}>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-brand">
            <Building2 className="h-6 w-6" aria-hidden />
          </span>
          <p className="mt-4 max-w-sm text-sm text-stone-500">
            {espace.residence
              ? "Aucun bâtiment n'existe encore dans votre résidence. Le Super Admin doit d'abord créer les bâtiments."
              : "Aucune résidence ne vous est encore attribuée. Contactez le Super Admin."}
          </p>
        </section>
      ) : residents ? (
        <>
          {isSuperAdmin && (
            <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-stone-500">{tText("Filtrer par résidence :")}</span>
                <select
                  value={selectedResidenceId}
                  onChange={(e) => setSelectedResidenceId(e.target.value)}
                  className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-sm font-semibold text-ink shadow-xs"
                >
                  <option value="all">{tText("Toutes les résidences")} ({residents.length})</option>
                  {residencesList.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nom} ({r.localisation})
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-stone-500">
                {rows.length} {locale === "ar" ? "ساكن معروض" : locale === "en" ? "resident(s) displayed" : `résident${rows.length > 1 ? "s" : ""} affiché${rows.length > 1 ? "s" : ""}`}
              </span>
            </div>
          )}
          <label className={`${card} flex items-center gap-3 px-4 py-3`}>
            <Search className="h-4 w-4 text-stone-400" aria-hidden />
            <span className="sr-only">{tText("Rechercher")}</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tText("Rechercher...")}
              className="w-full bg-transparent text-sm text-ink placeholder:text-stone-400 focus:outline-none"
            />
          </label>

          <ExportPeriodToolbar
            startDate={startDate}
            endDate={endDate}
            onPeriodChange={(s, e) => {
              setStartDate(s);
              setEndDate(e);
            }}
            onExportCsv={() => {
              const dataToExport = rows.map((r) => {
                const impaye = impayesMap.get(r.id);
                return {
                  "Nom complet": fullName(r),
                  Email: r.email,
                  Téléphone: r.telephone,
                  Bâtiment: r.batiment?.nom ?? "Non assigné",
                  Appartement: r.appartement?.nom ?? "Non assigné",
                  Étage: r.appartement?.etage !== undefined ? etageLabel(r.appartement.etage) : "-",
                  "Statut Cotisations": impaye ? `En retard (${impaye.moisImpayes} mois)` : "À jour",
                  "Total dû (DZD)": impaye ? impaye.totalDu : 0,
                };
              });
              downloadCsv(dataToExport, `registre-residents-${startDate}_${endDate}.csv`);
              notify("Registre des résidents exporté en CSV.");
            }}
            onPrint={() => window.print()}
            title="Période du registre"
          />

          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            toolbar={
              <div className="flex flex-wrap items-center justify-between gap-3">
                <FacetFilter
                  value={statutFilter}
                  onChange={setStatutFilter}
                  options={[
                    { id: "all", label: "Tous les résidents", count: totalCount },
                    { id: "paye", label: "À jour (Cotisations payées)", count: payesCount },
                    { id: "impaye", label: "Cotisations impayées", count: impayesCount },
                  ]}
                />
                <span className="text-xs font-semibold text-stone-500">
                  {rows.length} {locale === "ar" ? "ساكن معروض" : locale === "en" ? "resident(s) displayed" : `résident${rows.length > 1 ? "s" : ""} affiché${rows.length > 1 ? "s" : ""}`}
                </span>
              </div>
            }
            empty={
              residents.length === 0
                ? "Aucun résident pour le moment. Cliquez sur « Ajouter un résident »."
                : "Aucun résident ne correspond aux critères de recherche ou de filtre."
            }
          />
        </>
      ) : null}

      {adding && (espace?.residence || (isSuperAdmin && availableBatiments.length > 0)) && (
        <ResidentModal
          residenceNom={currentResidenceNom}
          batiments={availableBatiments}
          onClose={closeModal}
          onCreated={(r) => {
            setAdding(false);
            setVersion((v) => v + 1);
            setCreatedCredentials({ resident: r, password: r.temporaryPassword ?? "" });
            notify(`${fullName(r)} ajouté comme propriétaire de l'appartement ${r.appartement?.nom ?? ""}.`);
          }}
        />
      )}

      {editingResident && (espace?.residence || isSuperAdmin) && (
        <EditResidentModal
          resident={editingResident}
          batiments={availableBatiments}
          onClose={() => setEditingResident(null)}
          onUpdated={() => {
            setEditingResident(null);
            setVersion((v) => v + 1);
            notify("Résident mis à jour avec succès.");
          }}
        />
      )}

      {deletingResident && (
        <ConfirmModal
          isOpen={true}
          title="Supprimer le résident"
          message={`${tText("Êtes-vous sûr de vouloir supprimer")} « ${fullName(deletingResident)} » ? ${tText("Cela révoquera son accès et libérera l'appartement.")}`}
          confirmLabel="Supprimer définitivement"
          onCancel={() => setDeletingResident(null)}
          onConfirm={async () => {
            try {
              await deleteResident(deletingResident.id);
              notify(`Résident « ${fullName(deletingResident)} » supprimé.`);
              setDeletingResident(null);
              setVersion((v) => v + 1);
            } catch (err) {
              notify(describeError(err).message);
            }
          }}
        />
      )}

      {resettingResident && (
        <ConfirmModal
          title="Réinitialiser le mot de passe ?"
          description={`${fullName(resettingResident)} sera déconnecté(e) de l'application. Un nouveau mot de passe à usage unique sera généré ; il devra le changer à sa prochaine connexion.`}
          confirmLabel="Réinitialiser"
          onCancel={() => setResettingResident(null)}
          onConfirm={async () => {
            const target = resettingResident;
            setResettingResident(null);
            try {
              const password = await resetResidentPassword(target.id);
              setCreatedCredentials({ resident: target, password });
            } catch (err) {
              notify(describeError(err).message);
            }
          }}
        />
      )}

      {createdCredentials && (
        <ResidentCredentialsModal
          credentials={createdCredentials}
          residenceNom={espace?.residence?.nom ?? "Résidence"}
          onClose={() => setCreatedCredentials(null)}
        />
      )}
    </div>
  );
}

function ResidentCredentialsModal({
  credentials,
  residenceNom,
  onClose,
}: {
  credentials: { resident: Resident; password: string };
  residenceNom: string;
  onClose: () => void;
}) {
  const { tText } = useI18n();
  const [copied, setCopied] = useState(false);
  const { resident, password } = credentials;

  const copyText = `Bonjour ${resident.prenom},\nVoici vos identifiants pour accéder à l'application mobile City :\n- Email : ${resident.email}\n- Mot de passe : ${password}\n- Résidence : ${residenceNom} (${resident.batiment?.nom ?? ""} · Appt ${resident.appartement?.nom ?? ""})\nConnectez-vous pour suivre les annonces et régler vos charges.`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // ignore
    }
  }

  return (
    <Modal
      title="Accès résident créé !"
      description="Le compte du résident est prêt. Transmettez-lui ces identifiants pour qu'il puisse se connecter à l'application mobile."
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wide">{tText("Email de connexion")}</span>
            <Mono className="font-bold text-ink">{resident.email}</Mono>
          </div>
          <div className="flex items-center justify-between border-t border-stone-200/70 pt-2.5">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wide">{tText("Mot de passe initial")}</span>
            <div className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-brand" />
              <Mono className="font-bold text-brand">{password}</Mono>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-stone-200/70 pt-2.5">
            <span className="text-xs font-semibold text-stone-500 uppercase tracking-wide">{tText("Logement")}</span>
            <span className="text-sm font-semibold text-ink">
              {resident.batiment?.nom ?? tText("Bâtiment")} · {tText("Appt")} {resident.appartement?.nom ?? "—"}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-orange-50/70 border border-orange-200/60 p-3.5 text-xs text-stone-600 leading-relaxed">
          {tText("Le résident peut maintenant ouvrir l'application mobile City sur Android / iOS, saisir cet email et ce mot de passe, et accéder à son espace.")}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-xl bg-stone-100 px-4 py-2.5 text-xs font-bold text-ink hover:bg-stone-200 transition"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-stone-500" />}
            {copied ? tText("Copié !") : tText("Copier les identifiants (WhatsApp / SMS)")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={button("primary")}
          >
            {tText("Terminé")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ResidentModal({
  residenceNom,
  batiments,
  onClose,
  onCreated,
}: {
  residenceNom: string;
  batiments: BatimentDetail[];
  onClose: () => void;
  onCreated: (r: Resident) => void;
}) {
  const { tText } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [batimentId, setBatimentId] = useState(batiments[0]?.id ?? "");
  const [etage, setEtage] = useState(0);
  // Empty = the server generates a one-time password, shown once after creation.
  const [password, setPassword] = useState("");
  const [nin, setNin] = useState("");
  const activeBatId = batimentId || batiments[0]?.id || "";
  const batiment = batiments.find((b) => b.id === activeBatId);
  const freeFlats = batiment?.appartements.filter((a) => !a.proprietaire) ?? [];

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () =>
      onCreated(
        await createResident({
          prenom: formText(form, "prenom"),
          nom: formText(form, "nom"),
          email: formText(form, "email").toLowerCase(),
          telephone: formText(form, "telephone"),
          nin: nin.trim() || undefined,
          idBatiment: activeBatId,
          etage,
          appartement: formText(form, "appartement"),
          password: password.trim() || undefined,
        }),
      ),
    );
  }

  return (
    <Modal title="Ajouter un résident" description="Le résident est enregistré comme propriétaire et reçoit un accès à l'application mobile." onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-5">
        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold uppercase tracking-wide text-stone-500">{tText("Logement")}</legend>
          <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-2.5 text-sm">
            <span className="text-stone-500">{tText("Résidence")}</span>
            <span className="font-semibold text-ink">{residenceNom}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Bâtiment"
              value={batimentId}
              disabled={batiments.length === 1}
              onChange={(e) => {
                setBatimentId(e.target.value);
                setEtage(0);
              }}
              required
            >
              {batiments.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nom} ({b.etages} {tText("étages")})
                </option>
              ))}
            </SelectField>
            <SelectField label="Étage" value={etage} onChange={(e) => setEtage(Number(e.target.value))} required>
              {Array.from({ length: (batiment?.etages ?? 0) + 1 }, (_, i) => (
                <option key={i} value={i}>
                  {etageLabel(i)}
                </option>
              ))}
            </SelectField>
          </div>
          <Field
            label="Nom / numéro de l'appartement"
            name="appartement"
            required
            maxLength={20}
            placeholder="A12"
            autoComplete="off"
            list="free-flats"
            hint={
              freeFlats.length
                ? `${tText("Appartements libres dans ce bâtiment :")} ${freeFlats.map((a) => `${a.nom} (${etageLabel(a.etage)})`).join(", ")}. ${tText("Un nom nouveau crée l'appartement.")}`
                : tText("L'appartement sera créé dans ce bâtiment à l'étage choisi.")
            }
          />
          <datalist id="free-flats">
            {freeFlats
              .filter((a) => a.etage === etage)
              .map((a) => (
                <option key={a.id} value={a.nom} />
              ))}
          </datalist>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold uppercase tracking-wide text-stone-500">{tText("Informations du résident")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom" name="prenom" required maxLength={60} autoComplete="off" autoFocus />
            <Field label="Nom" name="nom" required maxLength={60} autoComplete="off" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="off" />
            <Field label="Téléphone" name="telephone" type="tel" required pattern="\+?[0-9]{8,15}" title={tText("8 à 15 chiffres, + facultatif")} placeholder="0555123456" />
          </div>
          <Field label="NIN (numéro d'identification nationale) — Optionnel" value={nin} onChange={(e) => setNin(e.target.value)} maxLength={30} autoComplete="off" />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold uppercase tracking-wide text-stone-500">{tText("Accès à l'application mobile")}</legend>
          <PasswordGeneratorInput
            label="Mot de passe initial (optionnel)"
            value={password}
            onChange={setPassword}
            hint="Laissez vide : un mot de passe à usage unique sera généré et affiché une seule fois. Le résident devra le changer à sa première connexion."
          />
        </fieldset>

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Ajouter le résident" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditResidentModal({
  resident,
  batiments,
  onClose,
  onUpdated,
}: {
  resident: Resident;
  batiments: BatimentDetail[];
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { tText } = useI18n();
  const { submitting, error, run } = useSubmit();
  const [prenom, setPrenom] = useState(resident.prenom);
  const [nom, setNom] = useState(resident.nom);
  const [email, setEmail] = useState(resident.email);
  const [telephone, setTelephone] = useState(resident.telephone);
  const [nin, setNin] = useState(resident.nin ?? "");
  const [batimentId, setBatimentId] = useState(resident.batiment?.id ?? batiments[0]?.id ?? "");
  const [etage, setEtage] = useState(resident.appartement?.etage ?? 0);
  const [appartement, setAppartement] = useState(resident.appartement?.nom ?? "");
  const [password, setPassword] = useState("");

  const activeBatId = batimentId || batiments[0]?.id || "";
  const batiment = batiments.find((b) => b.id === activeBatId);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await updateResident(resident.id, {
        prenom,
        nom,
        email: email.toLowerCase(),
        telephone,
        nin,
        idBatiment: batimentId,
        etage,
        appartement,
        ...(password.trim() ? { password: password.trim() } : {}),
      });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier le résident" description="Modifiez les informations personnelles ou le logement du propriétaire." onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-5">
        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold uppercase tracking-wide text-stone-500">{tText("Identité du propriétaire")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} required maxLength={60} autoFocus />
            <Field label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={60} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
            <Field label="Téléphone" type="tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} required pattern="\+?[0-9]{8,15}" title={tText("8 à 15 chiffres, + facultatif")} />
          </div>
          <Field
            label="NIN (numéro d'identification nationale) — Optionnel"
            value={nin ?? ""}
            onChange={(e) => setNin(e.target.value)}
            placeholder="Optionnel"
            className="font-mono"
          />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold uppercase tracking-wide text-stone-500">{tText("Logement")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Bâtiment"
              value={batimentId}
              onChange={(e) => {
                setBatimentId(e.target.value);
                setEtage(0);
              }}
              required
            >
              {batiments.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nom} ({b.etages} {tText("étages")})
                </option>
              ))}
            </SelectField>
            {batiment && (
              <SelectField label="Étage" value={String(etage)} onChange={(e) => setEtage(Number(e.target.value))} required>
                {Array.from({ length: batiment.etages + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {etageLabel(i)}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
          <Field
            label="Numéro / Nom de l'appartement"
            value={appartement}
            onChange={(e) => setAppartement(e.target.value)}
            required
            maxLength={40}
            placeholder="Ex : 12, A-04..."
          />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold uppercase tracking-wide text-stone-500">{tText("Changer le mot de passe (facultatif)")}</legend>
          <Field
            label="Nouveau mot de passe"
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            maxLength={128}
            placeholder="Laissez vide pour conserver l'actuel"
            hint="Laissez vide si vous ne souhaitez pas modifier le mot de passe."
          />
        </fieldset>

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}
