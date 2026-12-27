import { apiRequest } from "./api";
import { invalidateTags } from "./cache";
import type { BatimentDetail } from "./residences-api";

export type LigneImport = {
  // Line number in the person's file, so they can find it.
  ligne: number;
  nom: string;
  batiment: string;
  erreur?: string;
  resident?: { prenom: string; nom: string; email: string; telephone: string; nin?: string; idBatiment: string; etage: number; appartement: string };
};

export type ResultatImport = LigneImport & { password?: string };

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const batimentKey = (s: string) => plain(s).replace(/^(?:batiment|bat|bloc|block|building|immeuble|tour) (?=\S)/, "");

type Champ = "prenom" | "nom" | "email" | "telephone" | "batiment" | "etage" | "appartement" | "nin";

const COLONNES: Record<Champ, string[]> = {
  prenom: ["prenom", "first name"],
  nom: ["nom", "nom de famille", "last name"],
  email: ["email", "e mail", "mail", "adresse email"],
  telephone: ["telephone", "tel", "mobile", "phone", "numero de telephone"],
  batiment: ["batiment", "bat", "bloc", "immeuble", "building"],
  etage: ["etage", "floor"],
  appartement: ["appartement", "appt", "apt", "logement", "flat", "n appartement"],
  nin: ["nin"],
};
const NOMS: Record<Champ, string> = { prenom: "Prénom", nom: "Nom", email: "Email", telephone: "Téléphone", batiment: "Bâtiment", etage: "Étage", appartement: "Appartement", nin: "NIN" };

// Shown as the model to fill in. The sample line has no valid email, so it can never be imported by mistake.
export const MODELE = [
  { Prénom: "Exemple", Nom: "à remplacer", Email: "votre email", Téléphone: "0555 12 34 56", Bâtiment: "A", Étage: "1", Appartement: "A12", NIN: "" },
];

// Excel drops the first 0 of a phone number typed as a number: 555123456 is 0555123456.
function cleanPhone(value: string): string {
  const digits = value.replace(/[\s().-]/g, "");
  return /^[2-7]\d{7,8}$/.test(digits) ? `0${digits}` : digits;
}

function parseEtage(value: string): number {
  const v = plain(value);
  if (/^(rdc|rez de chaussee|ground)$/.test(v)) return 0;
  const n = /^(\d{1,3})(?: ?(?:er|e|eme|etage|etages))*$/.exec(v);
  return n ? Number(n[1]) : NaN;
}

/** Checks every line before anything is sent, so that mistakes are fixed in the file first. */
export function preparerImport(rows: string[][], batiments: BatimentDetail[]): LigneImport[] {
  const headerAt = rows.findIndex((r) => r.some((c) => COLONNES.email.includes(plain(c))));
  const header = (rows[headerAt] ?? []).map(plain);
  const colonne = Object.fromEntries(Object.entries(COLONNES).map(([champ, noms]) => [champ, header.findIndex((h) => noms.includes(h))])) as Record<Champ, number>;
  const requises = (["prenom", "nom", "email", "telephone", "batiment", "etage", "appartement"] as const).filter((c) => !(c === "batiment" && batiments.length === 1));
  const absentes = requises.filter((c) => colonne[c] < 0);
  if (headerAt < 0 || absentes.length) {
    throw new Error(`Colonnes manquantes : ${(headerAt < 0 ? requises : absentes).map((c) => NOMS[c]).join(", ")}.`);
  }

  const emails = new Set<string>();
  const logements = new Set<string>();
  const lignes: LigneImport[] = [];
  for (const [i, row] of rows.entries()) {
    if (i <= headerAt || row.every((c) => !c.trim())) continue;
    const v = (champ: Champ) => (colonne[champ] < 0 ? "" : (row[colonne[champ]] ?? "").trim());
    const batNom = v("batiment");
    const batiment = batiments.length === 1 && !batNom ? batiments[0] : (batiments.find((b) => plain(b.nom) === plain(batNom)) ?? batiments.find((b) => batimentKey(b.nom) === batimentKey(batNom)));
    const email = v("email").toLowerCase();
    const telephone = cleanPhone(v("telephone"));
    const etage = parseEtage(v("etage"));
    const appartement = v("appartement");
    const logement = `${batiment?.id}|${appartement.toLowerCase()}`;

    const vide = requises.find((c) => !v(c));
    const erreur = vide
      ? `Valeur manquante : ${NOMS[vide]}`
      : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
        ? "Adresse email incorrecte"
        : !/^\+?\d{8,15}$/.test(telephone)
          ? "Numéro de téléphone incorrect"
          : !batiment
            ? "Bâtiment introuvable dans cette résidence"
            : Number.isNaN(etage) || etage > batiment.etages
              ? "Étage incorrect pour ce bâtiment"
              : emails.has(email)
                ? "Email déjà utilisé plus haut dans le fichier"
                : logements.has(logement)
                  ? "Appartement déjà utilisé plus haut dans le fichier"
                  : undefined;
    emails.add(email);
    logements.add(logement);
    lignes.push({
      ligne: i + 1,
      nom: `${v("prenom")} ${v("nom")}`.trim(),
      batiment: batiment?.nom ?? batNom,
      erreur,
      resident: erreur ? undefined : { prenom: v("prenom"), nom: v("nom"), email, telephone, nin: v("nin") || undefined, idBatiment: batiment!.id, etage, appartement },
    });
  }
  return lignes;
}

// The server takes a little time per account, so a few at a time keeps the progress visible.
const PAR_ENVOI = 10;

/** Never throws once started: the passwords already created must reach the person. */
export async function importerResidents(lignes: LigneImport[], onProgress: (faits: number) => void): Promise<ResultatImport[]> {
  const pretes = lignes.filter((l) => l.resident);
  const resultats: ResultatImport[] = [];
  for (let i = 0; i < pretes.length; i += PAR_ENVOI) {
    const lot = pretes.slice(i, i + PAR_ENVOI);
    try {
      const { results } = await apiRequest<{ results: ({ ok: true; password: string } | { ok: false; message: string })[] }>("/residents/import", {
        method: "POST",
        body: { residents: lot.map((l) => l.resident) },
      });
      resultats.push(...lot.map((l, j) => { const r = results[j]!; return r.ok ? { ...l, password: r.password } : { ...l, erreur: r.message }; }));
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : "Serveur injoignable. Vérifiez votre connexion.";
      resultats.push(...pretes.slice(i).map((l) => ({ ...l, erreur: message })));
      break;
    }
    onProgress(resultats.length);
  }
  invalidateTags(["residents", "residences", "dashboard"]);
  return resultats;
}
