import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Icon, type IconName } from '@/components/icon';
import { Button, Card, Chip, Pill, SectionTitle, type PillTone } from '@/components/ui';
import { Brand, FontSize, Ink, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import type { Paiement, PaiementStatut } from '@/data/types';
import { isArabic, t } from '@/i18n';
import { shareReceipt } from '@/utils/receipt';
import { useTheme } from '@/hooks/use-theme';
import { formatDate, formatDZD } from '@/utils/format';
import { prochainPaiement, titrePaiement } from '@/utils/payments';

type Filter = 'tous' | PaiementStatut;

const STATUS: Record<PaiementStatut, { label: string; tone: PillTone; icon: IconName }> = {
  paye: { label: 'Payé', tone: 'success', icon: 'check' },
  en_attente: { label: 'En attente', tone: 'warning', icon: 'clock' },
  echoue: { label: 'Échoué', tone: 'danger', icon: 'error' },
};

const CATEGORY_ICON: Record<Paiement['categorie'], IconName> = {
  charges: 'building',
  abonnement: 'premium',
  travaux: 'receipt',
};

const MONTH_INITIALS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function monthlyTotals(paiements: Paiement[], reference: Date) {
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(reference.getFullYear(), reference.getMonth() - 5 + i, 1);
    const total = paiements
      .filter((p) => p.statut === 'paye')
      .filter((p) => {
        const pd = new Date(p.date);
        return pd.getFullYear() === d.getFullYear() && pd.getMonth() === d.getMonth();
      })
      .reduce((sum, p) => sum + p.montant, 0);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: isArabic() ? String(d.getMonth() + 1) : MONTH_INITIALS[d.getMonth()]!, total };
  });
}

function PaymentRow({ paiement, expanded, onToggle, last }: { paiement: Paiement; expanded: boolean; onToggle: () => void; last: boolean }) {
  const theme = useTheme();
  const { resident } = useAppState();
  const status = STATUS[paiement.statut];

  return (
    <View style={[!last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border }]}>
      <Pressable onPress={onToggle} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityState={{ expanded }}>
        <View style={[styles.rowIcon, { backgroundColor: theme.backgroundElement }]}>
          <Icon name={CATEGORY_ICON[paiement.categorie]} size={20} color={theme.text} />
        </View>
        <View style={styles.rowText}>
          <Text numberOfLines={2} style={[styles.rowTitle, { color: theme.text }]}>
            {titrePaiement(paiement)}
          </Text>
          <Text style={[styles.rowMeta, { color: theme.textSecondary }]}>
            {paiement.statut === 'paye' ? `${formatDate(paiement.date)} · ${t(paiement.methode)}` : t('Envoyé le {0}', formatDate(paiement.date))}
          </Text>
        </View>
        <View style={styles.rowRight}>
          <Text style={[styles.amount, { color: paiement.statut === 'echoue' ? theme.textMuted : theme.text }, paiement.statut === 'echoue' && styles.strike]}>
            {formatDZD(paiement.montant)}
          </Text>
          <Pill label={t(status.label)} tone={status.tone} />
        </View>
      </Pressable>

      {expanded && (
        <View style={[styles.details, { backgroundColor: theme.backgroundElement }]}>
          {paiement.statut === 'paye' ? (
            <>
              <View style={styles.detailLine}>
                <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{t('Référence')}</Text>
                <Text style={[styles.detailValue, { color: theme.text }]}>{paiement.reference}</Text>
              </View>
              <View style={styles.detailLine}>
                <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{t('Moyen de paiement')}</Text>
                <Text style={[styles.detailValue, { color: theme.text }]}>{t(paiement.methode)}</Text>
              </View>
              <Button label={t('Reçu PDF')} icon="download" variant="secondary" onPress={() => void shareReceipt(paiement, resident)} />
            </>
          ) : (
            <Button label={t('Comment payer ?')} icon="card" variant="secondary" onPress={showHowToPay} />
          )}
        </View>
      )}
    </View>
  );
}

export default function PaymentsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { paiements, comptesVisibles, refresh, refreshing } = useAppState();
  const [filter, setFilter] = useState<Filter>('tous');
  const [expanded, setExpanded] = useState<string | null>(null);

  const latest = paiements.length > 0 ? new Date(Math.max(...paiements.map((p) => new Date(p.date).getTime()))) : new Date();
  const year = latest.getFullYear();
  const paidThisYear = paiements.filter((p) => p.statut === 'paye' && new Date(p.date).getFullYear() === year).reduce((s, p) => s + p.montant, 0);
  const toSettle = paiements.filter((p) => p.statut !== 'paye');
  const resteDu = toSettle.reduce((s, p) => s + p.montant, 0);
  const nextDue = prochainPaiement(paiements);
  const months = monthlyTotals(paiements, latest);
  const maxMonth = Math.max(...months.map((m) => m.total), 1);
  const visible = paiements.filter((p) => filter === 'tous' || p.statut === filter);
  const count = (s: PaiementStatut) => paiements.filter((p) => p.statut === s).length;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.two }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.brand} colors={[theme.brand]} />}>
      <View>
        <Text style={[styles.title, { color: theme.text }]}>{t('Paiements')}</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t('Historique de vos charges de copropriété')}</Text>
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryGlow} />
        <Text style={styles.summaryLabel}>{resteDu > 0 ? t('Reste à payer') : t('Situation')}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.summaryAmount}>
          {resteDu > 0 ? formatDZD(resteDu) : t('À jour')}
        </Text>

        <View style={styles.summaryStats}>
          <View style={styles.summaryStat}>
            <Text style={styles.summaryStatValue}>{formatDZD(paidThisYear)}</Text>
            <Text style={styles.summaryStatLabel}>{t('Payé en {0}', year)}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryStat}>
            <Text style={styles.summaryStatValue}>{toSettle.length}</Text>
            <Text style={styles.summaryStatLabel}>{t('Mois à payer')}</Text>
          </View>
        </View>

        {/* Nothing paid lately: an empty chart would only take room. */}
        {months.some((m) => m.total > 0) && (
          <View style={styles.chart}>
            {months.map((m, i) => (
              <View key={m.key} style={styles.chartCol}>
                <View style={styles.chartTrack}>
                  <View style={[styles.chartBar, { height: `${Math.max((m.total / maxMonth) * 100, 4)}%`, backgroundColor: i === months.length - 1 ? Brand : '#78716C' }]} />
                </View>
                <Text style={styles.chartLabel}>{m.label}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {nextDue && (
        <Card style={[styles.next, { borderColor: theme.warning, borderWidth: 1 }]}>
          <View style={styles.due}>
            <View style={[styles.dueIcon, { backgroundColor: theme.warningSoft }]}>
              <Icon name="calendar" size={22} color={theme.warning} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.dueLabel, { color: theme.warning }]}>{t('Prochain paiement')}</Text>
              <Text numberOfLines={2} style={[styles.rowTitle, { color: theme.text }]}>
                {titrePaiement(nextDue)}
              </Text>
            </View>
            <Text style={[styles.dueAmount, { color: theme.text }]}>{formatDZD(nextDue.montant)}</Text>
          </View>
          <Button label={t('Comment payer ?')} icon="card" variant="brand" onPress={showHowToPay} />
        </Card>
      )}

      {comptesVisibles && (
        <Pressable accessibilityRole="button" onPress={() => router.push('/comptes')} style={({ pressed }) => pressed && { opacity: 0.8 }}>
          <Card style={styles.due}>
            <View style={[styles.dueIcon, { backgroundColor: theme.brandSoft }]}>
              <Icon name="chart" size={22} color={theme.brand} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>{t('Où va mon argent ?')}</Text>
              <Text style={[styles.rowMeta, { color: theme.textSecondary }]}>{t('Les comptes de la résidence, mois par mois')}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={theme.textMuted} />
          </Card>
        </Pressable>
      )}

      <View>
        <SectionTitle title={t('Historique')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <Chip label={t('Tous')} count={paiements.length} active={filter === 'tous'} onPress={() => setFilter('tous')} />
          <Chip label={t('Payés')} count={count('paye')} active={filter === 'paye'} onPress={() => setFilter('paye')} />
          <Chip label={t('En attente')} count={count('en_attente')} active={filter === 'en_attente'} onPress={() => setFilter('en_attente')} />
        </ScrollView>
      </View>

      <Card style={styles.list}>
        {visible.length === 0 ? (
          <Text reading style={[styles.empty, { color: theme.textSecondary }]}>
            {paiements.length === 0 ? t('Aucune charge pour le moment. Les appels de charges du syndic apparaîtront ici.') : t('Aucun paiement dans cette catégorie.')}
          </Text>
        ) : (
          visible.map((p, i) => (
            <PaymentRow key={p.id} paiement={p} expanded={expanded === p.id} onToggle={() => setExpanded((id) => (id === p.id ? null : p.id))} last={i === visible.length - 1} />
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  title: {
    fontSize: FontSize.xxl,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: FontSize.sm,
    marginTop: 2,
  },
  summary: {
    backgroundColor: Ink,
    borderRadius: Radius.xl,
    padding: Spacing.four,
    overflow: 'hidden',
  },
  summaryGlow: {
    position: 'absolute',
    top: -90,
    right: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Brand,
    opacity: 0.18,
  },
  summaryLabel: {
    color: '#A8A29E',
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  summaryAmount: {
    color: '#FFFFFF',
    fontSize: FontSize.display,
    fontWeight: '800',
    letterSpacing: -1,
    marginTop: 4,
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    height: 80,
    marginTop: Spacing.four,
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    height: '100%',
  },
  chartTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },
  chartBar: {
    width: '100%',
    borderRadius: 6,
  },
  chartLabel: {
    color: '#A8A29E',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  summaryStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.four,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#44403C',
  },
  summaryStat: {
    flex: 1,
  },
  summaryStatValue: {
    color: '#FFFFFF',
    fontSize: FontSize.lg,
    fontWeight: '800',
  },
  summaryStatLabel: {
    color: '#A8A29E',
    fontSize: FontSize.xs,
    fontWeight: '600',
    marginTop: 2,
  },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: '#44403C',
    marginHorizontal: Spacing.three,
  },
  next: {
    gap: Spacing.three,
  },
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dueIcon: {
    width: 46,
    height: 46,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dueLabel: {
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  dueAmount: {
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  filters: {
    gap: 8,
  },
  list: {
    padding: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  rowMeta: {
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 5,
  },
  amount: {
    fontSize: FontSize.sm,
    fontWeight: '800',
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  details: {
    gap: 10,
    marginHorizontal: 14,
    marginBottom: 14,
    padding: 14,
    borderRadius: Radius.md,
  },
  detailLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailLabel: {
    fontSize: FontSize.sm,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  empty: {
    textAlign: 'center',
    padding: Spacing.four,
  },
});

// Online payment needs a CIB / Edahabia gateway contract; until then residents pay the syndic,
// who records it and the app updates.
function showHowToPay() {
  Alert.alert(
    t('Comment payer ?'),
    t('Réglez vos charges auprès du syndic de votre résidence (espèces, carte CIB ou Edahabia, virement / CCP). Dès que le paiement est enregistré, il apparaît ici et votre solde est mis à jour.'),
  );
}

