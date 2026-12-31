"use client";

import { ChevronRight, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { getDocuments, type DocumentsData } from "@/lib/documents-api";
import { dettesParResident, financeTotals, getFinances, type FinancesData } from "@/lib/finances-api";
import { useI18n } from "@/lib/i18n";
import { getMaintenance, type MaintenanceData } from "@/lib/maintenance-api";
import { getPersonnel, type PersonnelData } from "@/lib/personnel-api";
import { getMonEspace, type MonEspace as Espace } from "@/lib/residences-api";
import { primaryRole } from "@/lib/roles";
import { BuildingView } from "./BuildingView";
import { useSession } from "./session";
import { SkeletonDashboard } from "./skeletons";
import { PageHeader, ProgressBar, button, card, describeError } from "./ui";

type Todo = { id: string; label: string; hint?: string; href: string; urgent?: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function MonEspace() {
  const { account } = useSession();
  const { tText, locale, formatCurrency } = useI18n();
  const role = primaryRole(account);

  const [loading, setLoading] = useState(true);
  const [espace, setEspace] = useState<Espace | null>(null);
  const [finances, setFinances] = useState<FinancesData | null>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceData | null>(null);
  const [personnel, setPersonnel] = useState<PersonnelData | null>(null);
  const [documents, setDocuments] = useState<DocumentsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getMonEspace(), getFinances(), getMaintenance(), getPersonnel(), getDocuments()]).then((results) => {
      if (!active) return;
      const [resEspace, resFin, resMaint, resPers, resDocs] = results;
      // A figure that failed to load must never pass for a real zero.
      // (403 is a normal refusal, e.g. no paid subscription yet: explained by its own screen.)
      const failed = results.find((r) => r.status === "rejected" && !(r.reason instanceof ApiError && r.reason.status === 403));
      setError(failed?.status === "rejected" ? describeError(failed.reason).message : null);
      if (resEspace.status === "fulfilled") setEspace(resEspace.value);
      if (resFin.status === "fulfilled") setFinances(resFin.value);
      if (resMaint.status === "fulfilled") setMaintenance(resMaint.value);
      if (resPers.status === "fulfilled") setPersonnel(resPers.value);
      if (resDocs.status === "fulfilled") setDocuments(resDocs.value);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [version]);

  if (loading) return <SkeletonDashboard />;

  if (error) {
    return (
      <Message title="Impossible de charger le tableau de bord" text={error}>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
          }}
          className={button("primary")}
        >
          {tText("Réessayer")}
        </button>
      </Message>
    );
  }

  const residence = espace?.residence;
  if (!residence) {
    return (
      <Message
        title="Aucune résidence attribuée"
        text="Votre compte responsable n'est pas encore lié à une résidence. Veuillez contacter le Super Administrateur pour finaliser votre affectation."
      />
    );
  }
  if (role === "admin" && !espace.abonnement) {
    return (
      <Message title="Abonnement en attente de validation" text={`Le Super Administrateur doit valider l'abonnement de « ${residence.nom} » pour ouvrir votre tableau de bord.`}>
        <Link href="/dashboard/profil" className={button("secondary")}>
          {tText("Consulter mon profil")}
        </Link>
      </Message>
    );
  }

  // A sub-admin works on one building; the server already limits their payments and incidents to it.
  const isSubAdmin = role === "sub_admin";
  const idBatiment = account.type === "Admin" ? account.idBatiment : undefined;
  const batiments = isSubAdmin ? espace.batiments.filter((b) => b.id === idBatiment) : espace.batiments;
  const appartements = batiments.flatMap((b) => b.appartements);
  const occupes = appartements.filter((a) => a.proprietaire).length;

  const data: FinancesData = finances ?? { impayes: [], derniersPaiements: [], totaux: { encaisse: 0, nombre: 0, parCarte: 0 }, mois: { recu: 0, logements: 0, payes: 0 }, depenses: [], factures: [] };
  const { impaye, solde, resteAPayer, nombreAPayer } = financeTotals(data);
  const { mois, derniersPaiements: derniers } = data;
  const nomDuMois = new Date().toLocaleDateString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-GB" : "fr-FR", { month: "long" });
  const retards = dettesParResident(data.impayes).length;

  const incidents = maintenance?.incidents ?? [];
  const urgents = incidents.filter((i) => i.priorite === "Haute").length;
  const pannes = maintenance?.pannesEquipement ?? [];
  const taches = (personnel?.taches ?? []).filter((x) => x.statut !== "Terminée");
  const contrats = (documents?.contrats ?? []).filter((c) => c.statut !== "Actif");

  const todos: Todo[] = [];
  if (!isSubAdmin && occupes > 0 && mois.logements === 0) {
    todos.push({ id: "generer", label: "Charges du mois à générer", hint: "Aucun logement n'a encore été facturé ce mois-ci.", href: "/dashboard/finances", urgent: true });
  }
  if (retards > 0) {
    todos.push({ id: "retards", label: plural(retards, "résident en retard", "résidents en retard"), hint: `${formatCurrency(impaye)} à encaisser`, href: "/dashboard/finances", urgent: true });
  }
  if (pannes.length > 0) {
    todos.push({ id: "pannes", label: plural(pannes.length, "équipement en panne", "équipements en panne"), hint: pannes.slice(0, 2).map((p) => p.equipement).join(", "), href: "/dashboard/maintenance", urgent: true });
  }
  if (incidents.length > 0) {
    todos.push({
      id: "incidents",
      label: plural(incidents.length, "incident ouvert", "incidents ouverts"),
      hint: urgents > 0 ? plural(urgents, "priorité haute", "priorités hautes") : undefined,
      href: "/dashboard/maintenance",
      urgent: urgents > 0,
    });
  }
  // Supplier invoices and contracts belong to the whole residence: only its Admin can act on them.
  if (!isSubAdmin && nombreAPayer > 0) {
    todos.push({ id: "factures", label: plural(nombreAPayer, "facture à payer", "factures à payer"), hint: formatCurrency(resteAPayer), href: "/dashboard/finances" });
  }
  if (!isSubAdmin && contrats.length > 0) {
    todos.push({ id: "contrats", label: plural(contrats.length, "contrat à renouveler", "contrats à renouveler"), hint: contrats.slice(0, 2).map((c) => c.objet).join(", "), href: "/dashboard/documents" });
  }
  if (taches.length > 0) {
    todos.push({ id: "taches", label: plural(taches.length, "tâche à faire", "tâches à faire"), href: "/dashboard/personnel" });
  }

  const nomBatiment = isSubAdmin ? batiments[0]?.nom : undefined;
  const taille = plural(appartements.length, "appartement", "appartements");

  return (
    <div className="space-y-6">
      <PageHeader
        title={nomBatiment ?? residence.nom}
        subtitle={[
          nomBatiment ? residence.nom : residence.localisation,
          nomBatiment ? null : tText(plural(batiments.length, "bâtiment", "bâtiments")),
          tText(taille),
        ]
          .filter(Boolean)
          .join(locale === "ar" ? "، " : ", ")}
        actions={
          <Link href="/dashboard/finances?payeur=" className={button("primary")}>
            <Wallet className="h-4 w-4" aria-hidden />
            {tText("Encaisser un paiement")}
          </Link>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        {/* On phones the to-do list comes before the buildings, which can be long. */}
        <div className="contents lg:col-span-2 lg:block lg:space-y-6">
          <section className={`${card} order-1 p-5 sm:p-6`}>
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
              <div>
                <h2 className="text-sm text-stone-600">{tText(`Reçu en ${nomDuMois}`)}</h2>
                <p className="mt-1 text-4xl font-semibold tabular-nums tracking-tight text-ink">{formatCurrency(mois.recu)}</p>
              </div>
              <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
                <div>
                  <dt className="text-stone-600">{tText("Encore dû")}</dt>
                  <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink">{formatCurrency(impaye)}</dd>
                </div>
                {/* Expenses are the whole residence's: a balance would mean nothing for one building. */}
                {!isSubAdmin && (
                  <div>
                    <dt className="text-stone-600">{tText("En caisse")}</dt>
                    <dd className={`mt-0.5 text-base font-semibold tabular-nums ${solde < 0 ? "text-red-700" : "text-ink"}`}>{formatCurrency(solde)}</dd>
                  </div>
                )}
              </dl>
            </div>
            {mois.logements > 0 && (
              <div className="mt-5">
                <ProgressBar value={(mois.payes / mois.logements) * 100} label={tText("Charges de ce mois")} />
                <p className="mt-2 text-sm text-stone-600">{tText(mois.payes === 1 ? `Charges de ce mois : 1 logement sur ${mois.logements} a payé` : `Charges de ce mois : ${mois.payes} logements sur ${mois.logements} ont payé`)}</p>
              </div>
            )}
          </section>

          <div className="order-3 min-w-0">
            <BuildingView batiments={batiments} canAdd={!isSubAdmin} />
          </div>
        </div>

        <div className="contents lg:block lg:space-y-6">
          <section className={`${card} order-2`}>
            <h2 className="px-5 pt-5 text-base font-semibold text-ink">{tText("À traiter")}</h2>
            {todos.length === 0 ? (
              <p className="px-5 pb-5 pt-2 text-sm text-stone-600">{tText("Rien à faire pour le moment.")}</p>
            ) : (
              <ul className="mt-2 divide-y divide-stone-100 pb-2">
                {todos.map((todo) => (
                  <li key={todo.id}>
                    <Link href={todo.href} className="flex items-center gap-3 px-5 py-3 transition hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${todo.urgent ? "bg-brand" : "bg-stone-300"}`} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink">{tText(todo.label)}</span>
                        {todo.hint && <span className="block truncate text-sm text-stone-600">{tText(todo.hint)}</span>}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-stone-500 rtl:rotate-180" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${card} order-4`}>
            <div className="flex items-center justify-between gap-3 px-5 pt-5">
              <h2 className="text-base font-semibold text-ink">{tText("Derniers paiements")}</h2>
              {derniers.length > 0 && (
                <Link href="/dashboard/finances" className="-my-2 py-2 text-sm font-semibold text-accent hover:underline">
                  {tText("Tout voir")}
                </Link>
              )}
            </div>
            {derniers.length === 0 ? (
              <p className="px-5 pb-5 pt-2 text-sm text-stone-600">{tText("Aucun paiement enregistré pour l'instant.")}</p>
            ) : (
              <ul className="mt-2 divide-y divide-stone-100 pb-2">
                {derniers.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{p.resident}</span>
                      <span className="block truncate text-stone-600">{tText(p.logement)}</span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className="block font-semibold tabular-nums text-ink">{formatCurrency(p.montant)}</span>
                      <span className="block tabular-nums text-stone-600">{p.date}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  const { tText } = useI18n();
  return (
    <section className={`${card} mx-auto max-w-xl px-6 py-10 text-center`}>
      <h1 className="text-xl font-semibold text-ink">{tText(title)}</h1>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">{tText(text)}</p>
      {children && <div className="mt-6">{children}</div>}
    </section>
  );
}
