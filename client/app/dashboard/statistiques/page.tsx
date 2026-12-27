"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDZD } from "@/lib/format";
import { getStats, type Stats } from "@/lib/platform-api";
import { BarList, ColumnChart, LineChart } from "../charts";
import { SkeletonKpiGrid, SkeletonBox } from "../skeletons";
import { Figures, FormError, PageHeader, Panel, button, card, describeError } from "../ui";
import { useI18n } from "@/lib/i18n";

const COLORS = { ink: "#1c1917", accent: "#b23a08", stone: "#78716c" };

const monthLabel = (mois: string, locale: string) => {
  const [year, month] = mois.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, 1)).toLocaleDateString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-GB" : "fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });
};

function cumulative(start: number, values: number[]): number[] {
  let total = start;
  return values.map((v) => (total += v));
}

export default function StatistiquesPage() {
  const { tText } = useI18n();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getStats()
      .then((s) => {
        if (!active) return;
        setStats(s);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(describeError(err).message);
      });
    return () => {
      active = false;
    };
  }, [version]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={tText("Statistiques")}
        actions={
          <button type="button" onClick={() => setVersion((v) => v + 1)} className={button("secondary")}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            {tText("Actualiser")}
          </button>
        }
      />

      {error && <FormError error={{ message: error, details: [] }} />}

      {!stats && !error ? (
        <div className="space-y-6">
          <SkeletonKpiGrid count={4} />
          <div className="grid gap-6 lg:grid-cols-2">
            <div className={`${card} p-6 space-y-4`}>
              <SkeletonBox className="h-5 w-48" />
              <SkeletonBox className="h-64 w-full rounded-2xl" />
            </div>
            <div className={`${card} p-6 space-y-4`}>
              <SkeletonBox className="h-5 w-48" />
              <SkeletonBox className="h-64 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      ) : stats ? (
        <StatsView stats={stats} />
      ) : null}
    </div>
  );
}

function StatsView({ stats }: { stats: Stats }) {
  const { tText, locale } = useI18n();
  const { totaux, revenus, baseline, mensuel } = stats;
  const labels = mensuel.map((m) => monthLabel(m.mois, locale));
  const comptes = totaux.admins + totaux.sousAdmins;

  return (
    <>
      <Figures
        items={[
          { label: "Résidences", value: totaux.residences },
          { label: "Bâtiments", value: totaux.batiments },
          { label: "Appartements", value: totaux.appartements, hint: `${totaux.appartementsAvecProprietaire} habités` },
          { label: "Résidents", value: totaux.users },
          { label: "Admins et sous-admins", value: comptes, hint: `${totaux.admins} admins, ${totaux.sousAdmins} sous-admins` },
          { label: "Abonnements en cours", value: totaux.souscriptionsActives, hint: `${totaux.souscriptions} au total` },
          { label: "Abonnements payés", value: formatDZD(revenus.encaisse) },
          { label: "À confirmer", value: formatDZD(revenus.enAttente), hint: `${totaux.souscriptionsImpayees} abonnements` },
        ]}
      />

      <Panel title="Évolution sur 12 mois">
        <LineChart
          labels={labels}
          series={[
            { name: tText("Résidences"), color: COLORS.accent, values: cumulative(baseline.residences, mensuel.map((m) => m.residences)) },
            { name: tText("Bâtiments"), color: COLORS.ink, values: cumulative(baseline.batiments, mensuel.map((m) => m.batiments)) },
            { name: tText("Comptes Admin / Sub Admin"), color: COLORS.stone, values: cumulative(baseline.comptes, mensuel.map((m) => m.comptes)) },
          ]}
        />
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Abonnements payés par mois (DZD)">
          <LineChart labels={labels} area unit=" DZD" series={[{ name: tText("Revenus encaissés"), color: COLORS.ink, values: mensuel.map((m) => m.revenus) }]} />
        </Panel>
        <Panel title="Nouveaux abonnements par mois">
          <ColumnChart labels={labels} values={mensuel.map((m) => m.souscriptions)} color={COLORS.ink} name={tText("Nouveaux abonnements")} />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Paiement des abonnements">
          <BarList
            items={[
              { label: tText("Payés"), value: totaux.souscriptionsPayees },
              { label: tText("Non payés"), value: totaux.souscriptionsImpayees },
            ]}
          />
        </Panel>
        <Panel title="Comptes par rôle">
          <BarList
            items={[
              { label: tText("Super Admins"), value: totaux.superAdmins },
              { label: tText("Admins"), value: totaux.admins },
              { label: tText("Sub Admins"), value: totaux.sousAdmins },
            ]}
          />
        </Panel>
        <Panel title="Occupation des appartements">
          <BarList
            items={[
              { label: tText("Avec propriétaire"), value: totaux.appartementsAvecProprietaire },
              { label: tText("Sans propriétaire"), value: totaux.appartements - totaux.appartementsAvecProprietaire },
            ]}
          />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Bâtiments par résidence">
          <BarList items={stats.batimentsParResidence.map((r) => ({ label: r.nom, value: r.batiments }))} empty={tText("Aucune résidence pour le moment.")} />
        </Panel>
        <Panel title="Abonnements par formule">
          <BarList items={stats.abonnementsParFormule.map((f) => ({ label: f.nom, value: f.souscriptions }))} empty={tText("Aucune formule d'abonnement pour le moment.")} />
        </Panel>
      </div>
    </>
  );
}
