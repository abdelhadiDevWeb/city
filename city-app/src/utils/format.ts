import { isArabic, MOIS_AR, t } from '@/i18n';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const MONTHS_LONG = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

const month = (index: number) => (isArabic() ? MOIS_AR : MONTHS)[index]!;

// "2026-11" → "Novembre 2026"
export function moisLabel(periode: string): string {
  const [year, m] = periode.split('-');
  return `${(isArabic() ? MOIS_AR : MONTHS_LONG)[Number(m) - 1]} ${year}`;
}

// Formatted by hand: Intl output differs between Hermes, JSC and browsers.
export function formatDZD(amount: number): string {
  const grouped = (Math.round(amount * 100) / 100)
    .toString().replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  // Non-breaking spaces keep the groups of digits in order in a right-to-left sentence.
  return isArabic() ? `${grouped.replace(/ /g, '\u00a0')} دج` : `${grouped} DA`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${month(d.getMonth())} ${d.getFullYear()}`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function timeAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return t('À l’instant');
  if (minutes < 60) return t('{0} min', minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('{0} h', hours);
  const days = Math.floor(hours / 24);
  if (days === 1) return t('Hier');
  if (days < 7) return t('{0} j', days);
  const d = new Date(iso);
  return `${d.getDate()} ${month(d.getMonth())}`;
}

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t('Aujourd’hui');
  if (d.toDateString() === yesterday.toDateString()) return t('Hier');
  return formatDate(iso);
}

export function fullName(person: { prenom: string; nom: string }): string {
  return `${person.prenom} ${person.nom}`;
}

export function initials(person: { prenom: string; nom: string }): string {
  return `${person.prenom[0] ?? ''}${person.nom[0] ?? ''}`.toUpperCase();
}
