import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Alert, Platform } from 'react-native';

import type { Paiement, Resident } from '@/data/types';
import { isArabic, t } from '@/i18n';
import { formatDate, formatDZD, fullName } from '@/utils/format';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function receiptHtml(p: Paiement, resident: Resident): string {
  const l = resident.logement;
  const rows = [
    [t('Reçu de'), fullName(resident)],
    [t('Logement'), [l?.batiment, l?.appartement && t('Appt {0}', l.appartement)].filter(Boolean).join(' · ')],
    [t('Pour'), t(p.libelle)],
    [t('Date'), formatDate(p.date)],
    [t('Moyen de paiement'), t(p.methode)],
    [t('Référence'), p.reference],
  ].filter(([, value]) => value);
  return `<!doctype html>
<html lang="${isArabic() ? 'ar' : 'fr'}" dir="${isArabic() ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><title>${escape(`${t('Reçu de paiement')} ${p.reference}`)}</title>
<style>
  @page { margin: 20mm; }
  body { font: 15px/1.6 system-ui, sans-serif; color: #1c1917; max-width: 640px; margin: 40px auto; padding: 0 20px; }
  header { border-bottom: 3px solid #ea580c; padding-bottom: 16px; }
  h1 { margin: 0; font-size: 24px; }
  header p, footer { color: #57534e; margin: 4px 0 0; }
  .total { font-size: 32px; font-weight: 700; margin: 24px 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: start; padding: 10px 0; border-bottom: 1px solid #e7e5e4; vertical-align: top; }
  th { width: 40%; font-weight: 500; color: #57534e; }
  footer { margin-top: 32px; font-size: 12px; }
</style></head>
<body>
  <header><h1>${escape(t('Reçu de paiement'))}</h1><p>${escape([l?.residence, l?.localisation].filter(Boolean).join(' · '))}</p></header>
  <p class="total">${escape(formatDZD(p.montant))}</p>
  <table>${rows.map(([label, value]) => `<tr><th>${escape(label!)}</th><td><bdi>${escape(value!)}</bdi></td></tr>`).join('')}</table>
  <footer>${escape(t('Document établi à partir des paiements enregistrés par le syndic.'))}</footer>
</body></html>`;
}

/** Makes the PDF on the phone and opens the share sheet (save, WhatsApp, email…). */
export async function shareReceipt(p: Paiement, resident: Resident): Promise<void> {
  const html = receiptHtml(p, resident);
  try {
    if (Platform.OS === 'web') {
      // Browsers make the PDF from their own print window.
      const page = window.open('', '_blank');
      if (!page) throw new Error('Autorisez les fenêtres de ce site, puis réessayez.');
      page.document.write(html);
      page.document.close();
      page.print();
      return;
    }
    const { uri } = await Print.printToFileAsync({ html });
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t('Reçu de paiement') });
  } catch (err) {
    Alert.alert(t('Reçu impossible'), t(err instanceof Error ? err.message : 'Réessayez plus tard.'));
  }
}
