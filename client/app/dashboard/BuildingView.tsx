"use client";

import { Phone, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { etageLabel, type BatimentDetail } from "@/lib/residences-api";
import { Modal, StatLine, button, card } from "./ui";

type Appartement = BatimentDetail["appartements"][number];
type Etat = "jour" | "retard" | "vide";

const etatDe = (a: Appartement): Etat => (!a.proprietaire ? "vide" : a.paiement?.statut === "impaye" ? "retard" : "jour");

const ETATS: Record<Etat, { label: string; window: string; swatch: string }> = {
  jour: { label: "À jour", window: "bg-stone-100 text-ink hover:bg-white", swatch: "border border-stone-400 bg-stone-100" },
  retard: { label: "En retard", window: "bg-brand font-semibold text-ink hover:bg-orange-400", swatch: "bg-brand" },
  vide: { label: "Vide", window: "border border-dashed border-stone-500 text-stone-300 hover:border-stone-300", swatch: "border border-dashed border-stone-500" },
};

// Highest floor first, the way one looks at a building.
function parEtage(appartements: Appartement[]): [number, Appartement[]][] {
  const etages = new Map<number, Appartement[]>();
  for (const a of appartements) etages.set(a.etage, [...(etages.get(a.etage) ?? []), a]);
  for (const liste of etages.values()) liste.sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }));
  return [...etages].sort(([a], [b]) => b - a);
}

// The residence drawn as its buildings: one window per flat, colored by who has paid.
export function BuildingView({ batiments, canAdd }: { batiments: BatimentDetail[]; canAdd: boolean }) {
  const { tText, formatCurrency } = useI18n();
  const [ouvert, setOuvert] = useState<{ appartement: Appartement; batiment: string } | null>(null);

  const tous = batiments.flatMap((b) => b.appartements);
  const nombre = (etat: Etat) => tous.filter((a) => etatDe(a) === etat).length;

  return (
    <section className={`${card} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-base font-semibold text-ink">{tText("Qui a payé")}</h2>
        {tous.length > 0 && (
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
            {(Object.keys(ETATS) as Etat[]).map((etat) => (
              <li key={etat} className="flex items-center gap-2">
                <span className={`h-3.5 w-3.5 rounded-sm ${ETATS[etat].swatch}`} aria-hidden />
                {tText(ETATS[etat].label)}
                <span className="font-semibold tabular-nums text-ink">{nombre(etat)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {batiments.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm text-stone-600">{tText("Aucun bâtiment pour le moment.")}</p>
          {canAdd && (
            <Link href="/dashboard/residences" className={`${button("secondary")} mt-4`}>
              {tText("Ajouter un bâtiment")}
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap items-end gap-x-8 gap-y-8">
          {batiments.map((b) => (
            <div key={b.id} className="w-full min-w-0 sm:w-auto sm:max-w-full">
              <div className="rounded-t-lg bg-ink p-3 pb-4">
                {b.appartements.length === 0 ? (
                  <p className="px-3 py-8 text-center text-sm text-stone-300">{tText("Aucun appartement")}</p>
                ) : (
                  <ul className="space-y-2">
                    {parEtage(b.appartements).map(([etage, liste]) => (
                      <li key={etage} className="flex items-start gap-3" aria-label={etageLabel(etage)}>
                        <span className="w-4 shrink-0 pt-2.5 text-center text-xs tabular-nums text-stone-300" aria-hidden>
                          {etage}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-wrap gap-2">
                          {liste.map((a) => {
                            const etat = etatDe(a);
                            const qui = a.proprietaire ? `${a.proprietaire.prenom} ${a.proprietaire.nom}, ` : "";
                            const texte = `${a.nom}, ${qui}${tText(ETATS[etat].label)}`;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                title={texte}
                                aria-label={texte}
                                onClick={() => setOuvert({ appartement: a, batiment: b.nom })}
                                className={`h-10 w-14 truncate rounded-sm px-1 text-xs tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink ${ETATS[etat].window}`}
                              >
                                <bdi>{a.nom}</bdi>
                              </button>
                            );
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="border-t-2 border-stone-300 pt-2 text-center text-sm font-semibold text-ink">{b.nom}</p>
            </div>
          ))}
        </div>
      )}

      {ouvert && <AppartementModal {...ouvert} formatCurrency={formatCurrency} onClose={() => setOuvert(null)} />}
    </section>
  );
}

function AppartementModal({
  appartement,
  batiment,
  formatCurrency,
  onClose,
}: {
  appartement: Appartement;
  batiment: string;
  formatCurrency: (n: number) => string;
  onClose: () => void;
}) {
  const { tText } = useI18n();
  const { proprietaire, paiement } = appartement;
  const enRetard = etatDe(appartement) === "retard";
  return (
    <Modal title={appartement.nom} description={`${batiment}, ${etageLabel(appartement.etage)}`} onClose={onClose}>
      {proprietaire ? (
        <>
          <div className="divide-y divide-stone-100">
            <StatLine label="Résident" value={<bdi>{`${proprietaire.prenom} ${proprietaire.nom}`}</bdi>} />
            <StatLine label="Téléphone" value={<bdi dir="ltr">{proprietaire.telephone}</bdi>} />
            <StatLine label="Encore dû" value={formatCurrency(paiement?.totalDu ?? 0)} strong={enRetard} />
            {enRetard && <StatLine label="Mois non payés" value={paiement?.moisImpayes ?? 0} />}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {enRetard && (
              <Link href={`/dashboard/finances?payeur=${encodeURIComponent(proprietaire.id)}`} className={button("primary")}>
                <Wallet className="h-4 w-4" aria-hidden />
                {tText("Encaisser")}
              </Link>
            )}
            <a href={`tel:${proprietaire.telephone}`} className={button("secondary")}>
              <Phone className="h-4 w-4" aria-hidden />
              {tText("Appeler")}
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-stone-600">{tText("Personne n'habite ce logement pour le moment.")}</p>
          <Link href="/dashboard/residents" className={`${button("secondary")} mt-6`}>
            {tText("Voir les résidents")}
          </Link>
        </>
      )}
    </Modal>
  );
}
