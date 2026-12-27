import type { Paiement } from '@/data/types';
import { t } from '@/i18n';
import { moisLabel } from '@/utils/format';

// "Charges de décembre 2026" → "Décembre 2026": in a list of charges, the month says it all and fits every phone.
export function titrePaiement(p: Paiement): string {
  return /^Charges d(?:e |')\p{L}+ \d{4}$/u.test(p.libelle) ? moisLabel(p.mois) : t(p.libelle);
}

// What to pay next: the oldest unpaid month, the one the syndic settles first
// (same order as `reglerDettes` on the server).
export function prochainPaiement(paiements: Paiement[]): Paiement | undefined {
  return paiements
    .filter((p) => p.statut === 'en_attente')
    .sort((a, b) => a.mois.localeCompare(b.mois) || a.date.localeCompare(b.date))[0];
}
