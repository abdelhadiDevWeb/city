"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { updateAutomatisation, type Automatisation as Reglages } from "@/lib/config-api";
import { useI18n } from "@/lib/i18n";
import { useSubmit } from "../forms";
import { Field, FormError, button, card } from "../ui";

function Reglage({ titre, detail, actif, onChange, disabled, children }: { titre: string; detail: string; actif: boolean; onChange: (v: boolean) => void; disabled: boolean; children?: ReactNode }) {
  const { tText } = useI18n();
  return (
    <div className="space-y-3 px-5 py-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={actif} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
        <span>
          <span className="block text-sm font-semibold text-ink">{tText(titre)}</span>
          <span className="block text-sm text-stone-500">{tText(detail)}</span>
        </span>
      </label>
      {actif && children && <div className="max-w-xs ps-8">{children}</div>}
    </div>
  );
}

export function Automatisation({ initial, canManage, sansCharge, onSaved }: { initial: Reglages; canManage: boolean; sansCharge: boolean; onSaved: (r: Reglages) => void }) {
  const { tText, formatDate } = useI18n();
  const { error, run } = useSubmit();
  const [r, setR] = useState(initial);
  const [jour, setJour] = useState(String(initial.jourCharges));
  const [jours, setJours] = useState(String(initial.rappelJours));
  const [enregistre, setEnregistre] = useState(initial);
  const change = (["chargesAuto", "rappelAuto", "comptesVisibles"] as const).some((k) => r[k] !== enregistre[k]) || jour !== String(enregistre.jourCharges) || jours !== String(enregistre.rappelJours);
  const [envoi, setEnvoi] = useState(false);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setEnvoi(true);
    void run(async () => {
      const saved = await updateAutomatisation({ chargesAuto: r.chargesAuto, jourCharges: Number(jour), rappelAuto: r.rappelAuto, rappelJours: Number(jours), comptesVisibles: r.comptesVisibles });
      setR(saved);
      setEnregistre(saved);
      onSaved(saved);
    }).finally(() => setEnvoi(false));
  }

  return (
    <form onSubmit={onSubmit} className={card}>
      <div className="divide-y divide-stone-100">
        <Reglage titre="Envoyer les charges chaque mois" detail="Les charges du mois sont créées et chaque résident est prévenu, sans rien faire." actif={r.chargesAuto} onChange={(chargesAuto) => setR({ ...r, chargesAuto })} disabled={!canManage}>
          <Field label="Jour du mois (1 à 28)" type="number" min={1} max={28} required value={jour} disabled={!canManage} onChange={(e) => setJour(e.target.value)} />
          {sansCharge ? (
            <p className="mt-2 text-sm font-medium text-amber-800">{tText("Ajoutez d'abord un type de charge actif : sans montant, rien ne sera envoyé.")}</p>
          ) : (
            enregistre.prochainEnvoi && !change && <p className="mt-2 text-sm text-stone-600">{tText("Prochain envoi :")} {formatDate(enregistre.prochainEnvoi, { day: "numeric", month: "long", year: "numeric" })}</p>
          )}
        </Reglage>
        <Reglage titre="Rappeler les charges non payées" detail="Un seul rappel poli par charge, dans l'application du résident." actif={r.rappelAuto} onChange={(rappelAuto) => setR({ ...r, rappelAuto })} disabled={!canManage}>
          <Field label="Nombre de jours après l'envoi" type="number" min={1} max={90} required value={jours} disabled={!canManage} onChange={(e) => setJours(e.target.value)} />
        </Reglage>
        <Reglage titre="Montrer les comptes aux résidents" detail="Dans l'application : total encaissé et dépenses payées du mois, par catégorie. Aucun nom n'est affiché." actif={r.comptesVisibles} onChange={(comptesVisibles) => setR({ ...r, comptesVisibles })} disabled={!canManage} />
      </div>
      {canManage && (
        <div className="space-y-3 border-t border-stone-200 px-5 py-4">
          <FormError error={error} />
          <button type="submit" disabled={!change || envoi} className={button("primary")}>
            {tText(envoi ? "Enregistrement..." : "Enregistrer")}
          </button>
        </div>
      )}
    </form>
  );
}
