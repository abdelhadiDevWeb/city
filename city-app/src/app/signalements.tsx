import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button, Card, Pill, type PillTone } from '@/components/ui';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { useAppState, type Incident } from '@/context/app-state';
import { t } from '@/i18n';
import { resolveImageUrl } from '@/services/api';
import { useTheme } from '@/hooks/use-theme';

const STATUT: Record<Incident['statut'], { label: string; tone: PillTone }> = {
  Nouveau: { label: 'Reçu', tone: 'neutral' },
  Planifié: { label: 'Planifié', tone: 'brand' },
  'En cours': { label: 'En cours', tone: 'warning' },
  Résolu: { label: 'Résolu', tone: 'success' },
};

export default function SignalementsScreen() {
  const theme = useTheme();
  const { incidents, refresh, refreshing } = useAppState();

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      data={incidents}
      keyExtractor={(i) => i.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      ListHeaderComponent={<Button label={t('Signaler un problème')} icon="plus" variant="brand" onPress={() => router.push('/signaler')} />}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Icon name="wrench" size={32} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>{t('Aucun signalement')}</Text>
          <Text reading style={[styles.emptyText, { color: theme.textSecondary }]}>{t('Une fuite, une panne, un problème dans les parties communes ? Signalez-le au syndic en quelques secondes.')}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Card style={styles.card}>
          <View style={styles.cardHead}>
            <Text reading style={[styles.cardTitle, { color: theme.text }]} numberOfLines={3}>
              {item.titre}
            </Text>
            <Pill label={t(STATUT[item.statut].label)} tone={STATUT[item.statut].tone} />
          </View>
          {!!item.description && (
            <Text reading style={[styles.cardText, { color: theme.textSecondary }]} numberOfLines={6}>
              {item.description}
            </Text>
          )}
          {item.photoUrl && <Image source={{ uri: resolveImageUrl(item.photoUrl) }} style={styles.photo} contentFit="cover" accessibilityLabel={t('Photo du problème')} />}
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {item.clotureLe ? t('{0} · signalé le {1} · résolu le {2}', t(item.lieu), item.signaleLe, item.clotureLe) : t('{0} · signalé le {1}', t(item.lieu), item.signaleLe)}
          </Text>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: 800, alignSelf: 'center' },
  card: { gap: Spacing.two },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, justifyContent: 'space-between' },
  cardTitle: { flex: 1, fontSize: FontSize.md, fontWeight: '700' },
  cardText: { fontSize: FontSize.sm, lineHeight: 20 },
  photo: { width: '100%', height: 180, borderRadius: Radius.md },
  meta: { fontSize: FontSize.xs },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.six, paddingHorizontal: Spacing.four },
  emptyTitle: { fontSize: FontSize.lg, fontWeight: '700' },
  emptyText: { fontSize: FontSize.sm, textAlign: 'center', lineHeight: 20 },
});
