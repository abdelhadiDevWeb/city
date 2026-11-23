import { router } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Pill, type PillTone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAppState, type Incident } from '@/context/app-state';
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
      ListHeaderComponent={<Button label="Signaler un problème" icon="plus" variant="brand" onPress={() => router.push('/signaler')} />}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Icon name="wrench" size={32} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Aucun signalement</Text>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>Une fuite, une panne, un problème dans les parties communes ? Signalez-le au syndic en quelques secondes.</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Card style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>
              {item.titre}
            </Text>
            <Pill label={STATUT[item.statut].label} tone={STATUT[item.statut].tone} />
          </View>
          {!!item.description && (
            <Text style={[styles.cardText, { color: theme.textSecondary }]} numberOfLines={3}>
              {item.description}
            </Text>
          )}
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {item.lieu} · signalé le {item.signaleLe}
            {item.clotureLe ? ` · résolu le ${item.clotureLe}` : ''}
          </Text>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { gap: Spacing.two },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, justifyContent: 'space-between' },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  cardText: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12 },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.six, paddingHorizontal: Spacing.four },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
