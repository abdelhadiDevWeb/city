"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import {
  getStats,
  listAdminsAbonnes,
  listFormules,
  listSousAdminsAbonnes,
  setStatutPaiement,
  suiviAbonnements,
  type AdminAbonne,
  type Formule,
  type SousAdminAbonne,
  type Stats,
  type SuiviAbonnement,
} from "@/lib/platform-api";
import { listResidences, type ResidenceSummary } from "@/lib/residences-api";
import { SkeletonDashboard } from "./skeletons";
import { DataTable, PageHeader, Pill, button, card, describeError, useToast, type Column } from "./ui";

type Donnees = { residences: ResidenceSummary[]; stats: Stats; formules: Formule[]; admins: AdminAbonne[]; sousAdmins: SousAdminAbonne[] };

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function SuperAdminOverview() {
  const { tText, locale, formatCurrency } = useI18n();
  const notify = useToast();
  const [data, setData] = useState<Donnees | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([listResidences(), getStats(), listFormules(), listAdminsAbonnes(), listSousAdminsAbonnes()])
      .then(([residences, stats, formules, admins, sousAdmins]) => {
        if (!active) return;
        setData({ residences, stats, formules, admins, sousAdmins });
        setError(null);
      })
      .catch((err) => {
        if (active) setError(describeError(err).message);
      });
    return () => {
      active = false;
    };
  }, [version]);

  if (error) {
    return (
      <section className={`${card} mx-auto max-w-xl px-6 py-10 text-center`}>
        <h1 className="text-xl font-semibold text-ink">{tText("Impossible de charger le tableau de bord")}</h1>
        <p className="mt-2 text-sm text-stone-600">{tText(error)}</p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setVersion((v) => v + 1);
          }}
          className={`${button("primary")} mt-6`}
        >
          {tText("Réessayer")}
        </button>
      </section>
    );
  }
  if (!data) return <SkeletonDashboard />;

  const { residences, stats, formules, admins, sousAdmins } = data;
  // Subscription dates are UTC midnights: shown in UTC, or they would slip by a day.
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale === "en" ? "en-GB" : "fr-FR", { timeZone: "UTC" });
  const suivi = suiviAbonnements(admins, sousAdmins);
  const sansAdmin = residences.find((r) => !r.admin);

  const etapes = [
    { label: "Créer une résidence", hint: "Son nom et son adresse suffisent pour commencer.", done: residences.length > 0, action: "Créer", href: "/dashboard/ajouter-residence?nouvelle=1" },
    { label: "Créer une formule d'abonnement", hint: "Le prix et la durée que paiera chaque résidence.", done: formules.some((f) => (f.cible ?? "admin") === "admin"), action: "Créer", href: "/dashboard/abonnements?nouvelle=1" },
    { label: "Nommer un Admin", hint: "La personne qui gère la résidence au quotidien.", done: residences.some((r) => r.admin), action: "Nommer", href: sansAdmin ? `/dashboard/ajouter-residence?id=${sansAdmin.id}` : "/dashboard/ajouter-residence" },
  ];
  const prochaine = etapes.findIndex((e) => !e.done);

  async function validerPaiement(ligne: Extract<SuiviAbonnement, { kind: "paiement" }>) {
    setBusy(ligne.souscription.id);
    try {
      await setStatutPaiement(ligne.souscription.id, true);
      notify("Paiement enregistré.");
      setVersion((v) => v + 1);
    } catch (err) {
      notify(describeError(err).message);
    } finally {
      setBusy(null);
    }
  }

  const colonnes: Column<ResidenceSummary>[] = [
    {
      header: "Résidence",
      cell: (r) => (
        <Link href={`/dashboard/ajouter-residence?id=${r.id}`} className="group block">
          <span className="block font-semibold text-ink group-hover:text-accent group-hover:underline">{r.nom}</span>
          <span className="block text-stone-600">{r.localisation}</span>
        </Link>
      ),
    },
    { header: "Bâtiments", cell: (r) => r.batiments },
    {
      header: "Admin",
      cell: (r) => (r.admin ? <span className="text-ink">{`${r.admin.prenom} ${r.admin.nom}`}</span> : <Pill tone="warning">Sans admin</Pill>),
    },
    {
      header: "Abonnement",
      cell: (r) => {
        const compte = r.admin && admins.find((a) => a.id === r.admin!.id);
        if (!compte) return <span className="text-stone-500">—</span>;
        const fin = suivi.finPayee.get(compte.id);
        return fin ? <span>{tText(`Jusqu'au ${date(fin)}`)}</span> : <Pill tone="warning">Accès bloqué</Pill>;
      },
    },
  ];

  const { encaisse, enAttente } = stats.revenus;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vue d'ensemble"
        subtitle={residences.length === 0 ? undefined : [
          plural(residences.length, "résidence", "résidences"),
          plural(stats.totaux.batiments, "bâtiment", "bâtiments"),
          plural(stats.totaux.appartements, "appartement", "appartements"),
        ]
          .map(tText)
          .join(locale === "ar" ? "، " : ", ")}
        actions={
          residences.length > 0 && (
            <Link href="/dashboard/ajouter-residence?nouvelle=1" className={button("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              {tText("Nouvelle résidence")}
            </Link>
          )
        }
      />

      {prochaine >= 0 && (
        <section className={card}>
          <h2 className="px-5 pt-5 text-base font-semibold text-ink sm:px-6">{tText("Pour commencer")}</h2>
          <ol className="mt-2 divide-y divide-stone-100 pb-2">
            {etapes.map((etape, i) => (
              <li key={etape.label} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 sm:px-6">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                    etape.done ? "bg-stone-100 text-stone-600" : i === prochaine ? "bg-ink text-white" : "border border-stone-300 text-stone-600"
                  }`}
                >
                  {etape.done ? <Check className="h-4 w-4" aria-label={tText("Fait")} /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${etape.done ? "text-stone-500" : "text-ink"}`}>{tText(etape.label)}</p>
                  {!etape.done && <p className="text-sm text-stone-600">{tText(etape.hint)}</p>}
                </div>
                {i === prochaine && (
                  <Link href={etape.href} className={button("primary")}>
                    {tText(etape.action)}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {residences.length > 0 && (
        <div className="grid items-start gap-6 lg:grid-cols-3">
          {/* Nobody can subscribe before the first account exists. */}
          {admins.length > 0 && (
            <>
              <section className={`${card} lg:col-span-2`}>
                <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
                  <h2 className="text-base font-semibold text-ink">{tText("Abonnements à suivre")}</h2>
                  <Link href="/dashboard/abonnements" className="-my-2 py-2 text-sm font-semibold text-accent hover:underline">
                    {tText("Tout voir")}
                  </Link>
                </div>
                {suivi.lignes.length === 0 ? (
                  <p className="px-5 pb-5 pt-2 text-sm text-stone-600 sm:px-6">{tText("Tous les abonnements sont à jour.")}</p>
                ) : (
                  <ul className="mt-2 max-h-[26rem] divide-y divide-stone-100 overflow-y-auto pb-2">
                    {suivi.lignes.map((ligne) => (
                      <li key={ligne.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3 sm:px-6">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${ligne.kind === "fin" ? "bg-stone-300" : "bg-brand"}`} aria-hidden />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="font-semibold text-ink">{ligne.nom}</p>
                          <p className="text-stone-600">{ligne.lieu ?? tText("Aucune résidence")}</p>
                        </div>
                        <div className="flex w-full items-center justify-between gap-4 ps-6 sm:w-auto sm:ps-0">
                          <p className="text-sm text-stone-600">
                            {ligne.kind === "paiement"
                              ? tText(`${formatCurrency(ligne.montant)} à confirmer`)
                              : ligne.kind === "fin"
                                ? tText(`Se termine le ${date(ligne.fin)}`)
                                : tText(ligne.fin ? `Terminé le ${date(ligne.fin)}` : "Aucun abonnement")}
                          </p>
                          {ligne.kind === "paiement" ? (
                            <button type="button" disabled={busy !== null} onClick={() => void validerPaiement(ligne)} className={button("secondary")}>
                              {tText("Marquer payé")}
                            </button>
                          ) : (
                            <Link href={`/dashboard/abonnements?attribuer=${encodeURIComponent(ligne.idCompte)}`} className={button("secondary")}>
                              {tText(ligne.kind === "aucun" && !ligne.fin ? "Attribuer" : "Renouveler")}
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className={`${card} p-5 sm:p-6`}>
                <h2 className="text-sm text-stone-600">{tText("Abonnements payés")}</h2>
                <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-ink">{formatCurrency(encaisse)}</p>
                {enAttente > 0 && <p className="mt-1 text-sm text-stone-600">{tText(`${formatCurrency(enAttente)} à confirmer`)}</p>}
                <RevenusParMois mensuel={stats.mensuel} />
              </section>
            </>
          )}

          <div className="min-w-0 space-y-3 lg:col-span-3">
            <h2 className="text-base font-semibold text-ink">{tText("Résidences")}</h2>
            <DataTable columns={colonnes} rows={residences} rowKey={(r) => r.id} pageSize={10} />
          </div>
        </div>
      )}
    </div>
  );
}

// Paid subscriptions of the last 12 months, by the month they start (same figures as Statistics).
function RevenusParMois({ mensuel }: { mensuel: Stats["mensuel"] }) {
  const { tText, locale, formatCurrency } = useI18n();
  const max = Math.max(...mensuel.map((m) => m.revenus));
  if (max <= 0) return null;
  const nom = (mois: string, style: "short" | "long") =>
    new Date(`${mois}-01T00:00:00Z`).toLocaleDateString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-GB" : "fr-FR", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });
  return (
    <figure className="mt-10">
      <ul className="flex h-28 items-end gap-0.5 border-b border-stone-300">
        {mensuel.map((m) => {
          const texte = `${nom(m.mois, "long")} : ${formatCurrency(m.revenus)}`;
          return (
            // The whole column answers the pointer, not only the bar.
            <li key={m.mois} tabIndex={0} aria-label={texte} className="group relative flex h-full flex-1 items-end justify-center focus-visible:outline-none">
              <span className="w-full max-w-5 rounded-t-sm bg-ink group-hover:bg-accent group-focus-visible:bg-accent" style={{ height: `${(m.revenus / max) * 100}%` }} />
              <span className="pointer-events-none absolute bottom-full start-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white group-hover:block group-focus-visible:block rtl:translate-x-1/2">
                {texte}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-1.5 flex justify-between text-xs text-stone-600" aria-hidden>
        <span>{nom(mensuel[0]!.mois, "short")}</span>
        <span>{nom(mensuel.at(-1)!.mois, "short")}</span>
      </div>
      <figcaption className="mt-2 text-xs text-stone-600">{tText("Par mois de début, sur 12 mois")}</figcaption>
    </figure>
  );
}
