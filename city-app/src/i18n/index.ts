import AsyncStorage from '@react-native-async-storage/async-storage';
import { reloadAppAsync } from 'expo';
import { I18nManager, Platform } from 'react-native';

import { AR } from './ar';

// The app speaks French or Arabic. Texts are written in French in the code and looked up here,
// including the ones the server sends (notices, errors, labels of charges).

export type Langue = 'fr' | 'ar';

const LANGUE_KEY = 'city.langue';
// Language the app was last restarted for, so a device that ignores the change cannot loop.
const RESTART_KEY = 'city.langue.restart';

// Fixed before the first screen is drawn: changing the language restarts the app.
let langue: Langue = 'fr';

export const isArabic = () => langue === 'ar';

export const MOIS_AR = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const DICTIONARY = new Map(Object.entries(AR));
const PATTERNS = Object.entries(AR)
  .filter(([fr]) => fr.includes('{0}'))
  // The most precise sentence first ("Reste à payer : {0}." before "{0} à payer.").
  .sort(([a], [b]) => b.length - a.length)
  .map(([fr, ar]) => ({ regex: new RegExp(`^${fr.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+?)')}$`, 's'), ar }));

const fill = (text: string, args: (string | number)[]) => text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ''));
// An Arabic sentence that starts with a Latin name still reads from right to left.
const fillArabic = (text: string, args: (string | number)[]) => `${text.startsWith('{') ? '\u200f' : ''}${fill(text, args)}`;

function translate(text: string): string {
  const exact = DICTIONARY.get(text);
  if (exact) return exact;
  const mois = /^(\p{L}+) (\d{4})$/u.exec(text);
  if (mois && MOIS_FR.includes(mois[1]!)) return `${MOIS_AR[MOIS_FR.indexOf(mois[1]!)]} ${mois[2]}`;
  // Amounts: a non-breaking space keeps the groups of digits in order in a right-to-left sentence.
  const montant = /^([\d\s.,]+) (?:DA|DZD)$/.exec(text);
  if (montant) return `${montant[1]!.replace(/\s/g, '\u00a0')} دج`;
  for (const { regex, ar } of PATTERNS) {
    const found = regex.exec(text);
    if (found) return fillArabic(ar, found.slice(1).map(translate));
  }
  return text;
}

/** `t('Bonjour {0}', prenom)`, or `t(message)` for a text received from the server. */
export function t(text: string, ...args: (string | number)[]): string {
  if (langue === 'fr') return args.length ? fill(text, args) : text;
  return args.length ? fillArabic(DICTIONARY.get(text) ?? text, args) : translate(text);
}

/** Phone numbers and emails keep their order inside an Arabic sentence. */
export const ltr = (text: string) => (langue === 'ar' ? `\u2066${text}\u2069` : text);

/** Reads the chosen language, or follows the device. Resolves to false when the app restarts. */
export async function loadLangue(): Promise<boolean> {
  let saved: string | null = null;
  try {
    saved = await AsyncStorage.getItem(LANGUE_KEY);
  } catch {
    // First launch, or storage unavailable: the language of the device.
  }
  const device = Platform.OS === 'web' ? navigator.language : Intl.DateTimeFormat().resolvedOptions().locale;
  langue = saved === 'ar' || saved === 'fr' ? saved : device.startsWith('ar') ? 'ar' : 'fr';

  if (Platform.OS === 'web') {
    document.documentElement.lang = langue;
    document.documentElement.dir = langue === 'ar' ? 'rtl' : 'ltr';
    return true;
  }
  return applyDirection();
}

// The reading direction is a setting of the phone app itself: it is only read when it starts.
async function applyDirection(): Promise<boolean> {
  if (I18nManager.isRTL === isArabic()) return true;
  I18nManager.allowRTL(isArabic());
  I18nManager.forceRTL(isArabic());
  try {
    if ((await AsyncStorage.getItem(RESTART_KEY)) === langue) return true;
    await AsyncStorage.setItem(RESTART_KEY, langue);
    await reloadAppAsync();
    return false;
  } catch {
    return true;
  }
}

export async function changeLangue(next: Langue): Promise<void> {
  if (next === langue) return;
  await AsyncStorage.setItem(LANGUE_KEY, next);
  if (Platform.OS === 'web') {
    window.location.reload();
    return;
  }
  await AsyncStorage.removeItem(RESTART_KEY);
  I18nManager.allowRTL(next === 'ar');
  I18nManager.forceRTL(next === 'ar');
  await reloadAppAsync();
}
