import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { Button, Card, SectionTitle } from '@/components/ui';
import { FontSize, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { describeError } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/services/api';
import { formatDZD, moisLabel } from '@/utils/format';
import { t } from '@/i18n';

type Comptes = { visible: false; periode: string } | { visible: true; periode: string; recettes: number; depenses: number; categories: { nom: string; montant: number }[] };

function decaler(periode: string, mois: number): string {
  const [y, m] = periode.split('-').map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + mois, 1));
  return d.toISOString().slice(0, 7);
}

// What the residence received and spent in a month. No name is shown.
export default function ComptesScreen() {
  const theme = useTheme();
  const [comptes, setComptes] = useState<Comptes | null>(null);
  // The current month, as the server sees it: nothing to show after it.
  const [dernier, setDernier] = useState<string | null>(null);
  const [demande, setDemande] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let active = true;
    api<Comptes>(`/me/comptes${demande ? `?periode=${demande}` : ''}`)
      .then((c) => {
        if (!active) return;
        setComptes(c);
        setError(null);
        if (!demande) setDernier(c.periode);
      })
      .catch((err: unknown) => active && setError(describeError(err)));
    return () => {
      active = false;
    };
  }, [demande, essai]);

  const retry = useCallback(() => {
    setError(null);
    setEssai((n) => n + 1);
  }, []);

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text reading style={[styles.message, { color: theme.textSecondary }]}>{error}</Text>
        <Button label={t('Réessayer')} variant="secondary" onPress={retry} />
      </View>
    );
  }
  if (!comptes) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.brand} />
      </View>
    );
  }
  if (!comptes.visible) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Icon name="lock" size={32} color={theme.textMuted} />
        <Text reading style={[styles.message, { color: theme.textSecondary }]}>{t('Votre syndic ne partage pas les comptes pour le moment.')}</Text>
      </View>
    );
  }

  const periode = demande ?? comptes.periode;
  const loading = periode !== comptes.periode;
  const max = Math.max(1, ...comptes.categories.map((c) => c.montant));

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <View style={styles.month}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Mois précédent')} onPress={() => setDemande(decaler(periode, -1))} style={styles.arrow}>
          <Icon name="chevronLeft" size={24} color={theme.text} />
        </Pressable>
        <Text accessibilityLiveRegion="polite" style={[styles.monthLabel, { color: theme.text }]}>
          {moisLabel(periode)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Mois suivant')}
          disabled={periode === dernier}
          onPress={() => setDemande(decaler(periode, 1))}
          style={[styles.arrow, periode === dernier && { opacity: 0.25 }]}>
          <Icon name="chevronRight" size={24} color={theme.text} />
        </Pressable>
      </View>

      <View style={[styles.totals, loading && { opacity: 0.5 }]}>
        <Card style={styles.total}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>{t('Encaissé')}</Text>
          <Text style={[styles.totalValue, { color: theme.success }]}>{formatDZD(comptes.recettes)}</Text>
        </Card>
        <Card style={styles.total}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>{t('Dépensé')}</Text>
          <Text style={[styles.totalValue, { color: theme.text }]}>{formatDZD(comptes.depenses)}</Text>
        </Card>
      </View>

      <View style={loading && { opacity: 0.5 }}>
        <SectionTitle title={t('Dépenses du mois')} />
        <Card style={styles.list}>
          {comptes.categories.length === 0 ? (
            <Text reading style={[styles.message, { color: theme.textSecondary }]}>{t('Aucune dépense payée ce mois-ci.')}</Text>
          ) : (
            comptes.categories.map((c) => (
              <View key={c.nom} style={styles.categorie}>
                <View style={styles.ligne}>
                  <Text reading style={[styles.nom, { color: theme.text }]}>{t(c.nom)}</Text>
                  <Text style={[styles.montant, { color: theme.text }]}>{formatDZD(c.montant)}</Text>
                </View>
                <View style={[styles.barre, { backgroundColor: theme.backgroundElement }]}>
                  <View style={[styles.barrePleine, { backgroundColor: theme.brand, width: `${(c.montant / max) * 100}%` }]} />
                </View>
              </View>
            ))
          )}
        </Card>
        <Text reading style={[styles.note, { color: theme.textMuted }]}>{t('Seules les dépenses déjà payées sont comptées.')}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.five },
  message: { fontSize: FontSize.md, lineHeight: 24, textAlign: 'center' },
  content: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { fontSize: FontSize.lg, fontWeight: '700' },
  // The two cards go one under the other when the amounts are long.
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  total: { flexGrow: 1, minWidth: '40%', gap: 4 },
  totalLabel: { fontSize: FontSize.sm, fontWeight: '600' },
  totalValue: { fontSize: FontSize.xl, fontWeight: '800' },
  list: { gap: Spacing.three },
  categorie: { gap: 6 },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  nom: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
  montant: { fontSize: FontSize.sm, fontWeight: '700' },
  barre: { height: 8, borderRadius: Radius.full, overflow: 'hidden' },
  barrePleine: { height: '100%', borderRadius: Radius.full },
  note: { fontSize: FontSize.xs, marginTop: Spacing.two },
});
