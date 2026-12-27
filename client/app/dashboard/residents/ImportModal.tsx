"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import type { BatimentDetail } from "@/lib/residences-api";
import { MODELE, importerResidents, preparerImport, type LigneImport, type ResultatImport } from "@/lib/residents-import";
import { readSpreadsheet } from "@/lib/spreadsheet";
import { useI18n } from "@/lib/i18n";
import { FormError, Modal, ProgressBar, button, downloadCsv } from "../ui";

export function ImportResidentsModal({ batiments, onClose, onImported }: { batiments: BatimentDetail[]; onClose: () => void; onImported: () => void }) {
  const { tText } = useI18n();
  const [lignes, setLignes] = useState<LigneImport[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [faits, setFaits] = useState<number | null>(null);
  const [resultats, setResultats] = useState<ResultatImport[] | null>(null);
  const [telecharge, setTelecharge] = useState(false);

  const pretes = lignes?.filter((l) => !l.erreur) ?? [];
  const crees = resultats?.filter((r) => r.password) ?? [];
  const refusees = [...(lignes ?? []).filter((l) => l.erreur), ...(resultats ?? []).filter((r) => r.erreur)];
  const enCours = faits !== null && !resultats;

  async function choisir(file: File | undefined) {
    setErreur(null);
    setLignes(null);
    if (!file) return;
    try {
      const trouvees = preparerImport(await readSpreadsheet(file), batiments);
      if (trouvees.length === 0) throw new Error("Aucun résident trouvé dans ce fichier.");
      setLignes(trouvees);
    } catch (err) {
      setErreur((err as Error).message);
    }
  }

  async function importer() {
    setFaits(0);
    setResultats(await importerResidents(pretes, setFaits));
    onImported();
  }

  function telechargerAcces() {
    downloadCsv(
      crees.map((r) => ({ Nom: r.nom, Bâtiment: r.batiment, Appartement: r.resident!.appartement, Email: r.resident!.email, "Mot de passe": r.password })),
      "acces-residents.csv",
    );
    setTelecharge(true);
  }

  // The passwords are never shown again: closing must not lose them by accident.
  const peutFermer = !enCours && (crees.length === 0 || telecharge);

  return (
    <Modal title="Importer des résidents" description="Ajoutez tous vos résidents en une fois, depuis un fichier Excel ou CSV." onClose={() => peutFermer && onClose()}>
      <div className="space-y-4">
        {!resultats && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-3 text-sm">
              <span className="text-stone-600">{tText("Remplissez le modèle, une ligne par résident.")}</span>
              <button type="button" onClick={() => downloadCsv(MODELE, "modele-residents.csv")} className={button("secondary", "sm")}>
                <Download className="h-3.5 w-3.5" aria-hidden />
                {tText("Télécharger le modèle")}
              </button>
            </div>
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-stone-300 px-4 py-6 text-center text-sm text-stone-600 focus-within:border-accent hover:border-accent">
              <FileSpreadsheet className="h-6 w-6 text-accent" aria-hidden />
              <span className="font-semibold text-ink">{tText("Choisir le fichier (.xlsx ou .csv)")}</span>
              <input type="file" accept=".xlsx,.csv" disabled={enCours} className="sr-only" onChange={(e) => void choisir(e.target.files?.[0])} />
            </label>
          </>
        )}

        <FormError error={erreur ? { message: erreur, details: [] } : null} />

        {lignes && !resultats && (
          <p className="text-sm font-semibold text-ink">
            {pretes.length} {tText("résident(s) prêt(s) à importer")}
            {refusees.length > 0 && <span className="text-red-600">{` · ${refusees.length} ${tText("ligne(s) à corriger")}`}</span>}
          </p>
        )}
        {resultats && (
          <p className="text-sm font-semibold text-ink">
            {crees.length} {tText("résident(s) importé(s)")}
            {refusees.length > 0 && <span className="text-red-600">{` · ${refusees.length} ${tText("ligne(s) non importée(s)")}`}</span>}
          </p>
        )}

        {refusees.length > 0 && (
          <ul className="max-h-48 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 px-4 text-sm">
            {refusees.map((l) => (
              <li key={l.ligne} className="py-2.5">
                <span className="font-medium text-ink">
                  {tText("Ligne")} {l.ligne}
                  {l.nom && ` · ${l.nom}`}
                </span>
                <span className="block text-xs text-red-600">{tText(l.erreur!)}</span>
              </li>
            ))}
          </ul>
        )}

        {enCours && <ProgressBar label="Import en cours..." value={Math.round((faits / Math.max(1, pretes.length)) * 100)} />}

        {crees.length > 0 && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p>{tText("Téléchargez les mots de passe maintenant : ils ne seront plus affichés. Chaque résident devra changer le sien à sa première connexion.")}</p>
            <button type="button" onClick={telechargerAcces} className={button("primary", "sm")}>
              <Download className="h-3.5 w-3.5" aria-hidden />
              {tText("Télécharger les mots de passe")}
            </button>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          {resultats ? (
            <button type="button" disabled={!peutFermer} onClick={onClose} className={button("primary")}>
              {tText("Terminé")}
            </button>
          ) : (
            <>
              <button type="button" disabled={enCours} onClick={onClose} className={button("secondary")}>
                {tText("Annuler")}
              </button>
              <button type="button" disabled={enCours || pretes.length === 0} onClick={() => void importer()} className={button("primary")}>
                {tText("Importer")}
                {pretes.length > 0 && ` (${pretes.length})`}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
