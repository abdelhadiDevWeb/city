import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Avatar } from '@/components/avatar';
import { Icon, type IconName } from '@/components/icon';
import { LanguageSwitch } from '@/components/language-switch';
import { Button, Card, Pill, SectionTitle } from '@/components/ui';
import { Brand, Control, FontSize, Ink, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { ltr, t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import { formatDate, formatDZD, fullName } from '@/utils/format';

const COVER_BARS = [40, 70, 52, 96, 60, 84, 46, 110, 66, 90, 54, 76];

function InfoRow({ icon, label, value, last }: { icon: IconName; label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.infoRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border }]}>
      <View style={[styles.infoIcon, { backgroundColor: theme.backgroundElement }]}>
        <Icon name={icon} size={18} color={theme.textSecondary} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>{label}</Text>
        <Text reading style={[styles.infoValue, { color: theme.text }]}>{value}</Text>
      </View>
    </View>
  );
}

function LinkRow({ icon, label, href, badge, last }: { icon: IconName; label: string; href: Href; badge?: number; last?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.navigate(href)}
      style={({ pressed }) => [styles.infoRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border }, pressed && { opacity: 0.6 }]}>
      <View style={[styles.infoIcon, { backgroundColor: theme.brandSoft }]}>
        <Icon name={icon} size={18} color={theme.brandText} />
      </View>
      <Text style={[styles.linkLabel, { color: theme.text }]}>{label}</Text>
      {!!badge && (
        <View style={[styles.badge, { backgroundColor: theme.brand }]}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
      <Icon name="chevronRight" size={16} color={theme.textMuted} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { resident, dues, posts, unreadCount, signOut } = useAppState();
  const aJour = dues.totalDu === 0;

  const myPosts = posts.filter((p) => p.author.id === resident.id);
  const likesReceived = myPosts.reduce((sum, p) => sum + p.likes, 0);
  const commentsWritten = posts.reduce((sum, p) => sum + p.comments.filter((c) => c.author.id === resident.id).length, 0);

  function confirmSignOut() {
    if (Platform.OS === 'web') {
      void signOut();
      return;
    }
    Alert.alert(t('Se déconnecter'), t('Voulez-vous vraiment vous déconnecter ?'), [
      { text: t('Annuler'), style: 'cancel' },
      { text: t('Se déconnecter'), style: "destructive", onPress: () => void signOut() },
    ]);
  }

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.scroll}>
      <View style={[styles.cover, { paddingTop: insets.top + 56 }]}>
        <View style={styles.coverGlow} />
        <View style={styles.coverSkyline}>
          {COVER_BARS.map((h, i) => (
            <View key={i} style={[styles.coverBar, { height: h, opacity: i % 3 === 0 ? 0.35 : 0.18 }]} />
          ))}
        </View>
      </View>

      <View style={styles.content}>
        <View style={styles.identity}>
          <View style={[styles.avatarWrap, { backgroundColor: theme.background }]}>
            <Avatar person={resident} size={92} />
          </View>
          <Text style={[styles.name, { color: theme.text }]}>{fullName(resident)}</Text>
          <Text style={[styles.role, { color: theme.textSecondary }]}>
            {t('Résident · {0} · Appt {1}', resident.logement?.batiment || t('Bâtiment'), resident.logement?.appartement || '—')}
          </Text>
          <View style={styles.identityPills}>
            <Pill label={resident.logement?.residence || t('Ma Résidence')} tone="neutral" icon="location" />
            {aJour && <Pill label={t('Charges à jour')} tone="success" icon="check" />}
          </View>
        </View>

        <Card style={styles.stats}>
          {[
            { value: myPosts.length, label: t('Publications') },
            { value: likesReceived, label: t('J’aime reçus') },
            { value: commentsWritten, label: t('Commentaires') },
          ].map((s, i) => (
            <View key={s.label} style={[styles.stat, i > 0 && { borderStartWidth: StyleSheet.hairlineWidth, borderColor: theme.border }]}>
              <Text style={[styles.statValue, { color: theme.text }]}>{s.value}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{s.label}</Text>
            </View>
          ))}
        </Card>

        <View>
          <SectionTitle title={t('Mes charges')} />
          <Pressable onPress={() => router.push("/payments")} accessibilityRole="button" accessibilityLabel={t('Voir mes paiements')} style={styles.subscription}>
            <View style={styles.subscriptionGlow} />
            <View style={styles.subscriptionHead}>
              <View style={styles.crown}>
                <Icon name="receipt" size={22} color={Ink} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.planLabel}>{aJour ? t('Situation') : t('Reste à payer')}</Text>
                <Text style={styles.planName}>{aJour ? t('À jour') : formatDZD(dues.totalDu)}</Text>
              </View>
              <View style={[styles.statusChip, { backgroundColor: aJour ? "rgba(52,211,153,0.15)" : "rgba(248,113,113,0.15)" }]}>
                <Icon name={aJour ? "check" : "error"} size={13} color={aJour ? "#34D399" : "#F87171"} />
                <Text style={[styles.statusText, { color: aJour ? "#34D399" : "#F87171" }]}>{aJour ? t('Payé') : t('Impayé')}</Text>
              </View>
            </View>
            <Text style={styles.daysLeft}>{t('Total réglé : {0} · Voir le détail', formatDZD(dues.totalPaye))}</Text>
          </Pressable>
        </View>

        <View>
          <SectionTitle
            title={t('Informations du compte')}
            action={
              <Pressable accessibilityRole="button" onPress={() => router.push('/edit-profile')} style={styles.editLink}>
                <Icon name="edit" size={14} color={theme.brandText} />
                <Text style={[styles.editText, { color: theme.brandText }]}>{t('Modifier')}</Text>
              </Pressable>
            }
          />
          <Card style={styles.listCard}>
            <InfoRow icon="mail" label={t('Email')} value={ltr(resident.email || '—')} />
            <InfoRow icon="phone" label={t('Téléphone')} value={ltr(resident.telephone || '—')} />
            <InfoRow
              icon="building"
              label={t('Résidence')}
              value={
                resident.logement?.localisation
                  ? `${resident.logement.residence} · ${resident.logement.localisation}`
                  : (resident.logement?.residence || t('Ma Résidence'))
              }
            />
            <InfoRow
              icon="home"
              label={t('Logement')}
              value={t('{0} · {1} · Appt {2}', resident.logement?.batiment || t('Bâtiment'), resident.logement?.etage ? t('{0}e étage', resident.logement.etage) : t('rez-de-chaussée'), resident.logement?.appartement || '—')}
            />
            <InfoRow icon="calendar" label={t('Membre depuis')} value={formatDate(resident.createdAt)} last />
          </Card>
        </View>

        <View>
          <SectionTitle title={t('Langue')} />
          <LanguageSwitch />
        </View>

        <View>
          <SectionTitle title={t('Raccourcis')} />
          <Card style={styles.listCard}>
            <LinkRow icon="person" label={t('Modifier mes informations')} href="/edit-profile" />
            <LinkRow icon="receipt" label={t('Historique des paiements')} href="/payments" />
            <LinkRow icon="wrench" label={t('Mes signalements')} href="/signalements" />
            <LinkRow icon="bell" label={t('Notifications')} href="/notifications" badge={unreadCount} />
            <LinkRow icon="key" label={t('Changer mon mot de passe')} href="/edit-profile" last />
          </Card>
        </View>

        <Button label={t('Se déconnecter')} icon="logout" variant="danger" onPress={confirmSignOut} />
        <Text style={[styles.version, { color: theme.textMuted }]}>City Connect · v{Constants.expoConfig?.version}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scroll: {
    paddingBottom: Spacing.five,
  },
  cover: {
    height: 170,
    backgroundColor: Ink,
    overflow: 'hidden',
  },
  coverGlow: {
    position: 'absolute',
    top: -100,
    left: -60,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: Brand,
    opacity: 0.22,
  },
  coverSkyline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
  },
  coverBar: {
    flex: 1,
    backgroundColor: Brand,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  content: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  identity: {
    alignItems: 'center',
    marginTop: -52,
  },
  avatarWrap: {
    padding: 5,
    borderRadius: 60,
  },
  name: {
    fontSize: FontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 8,
  },
  role: {
    fontSize: FontSize.sm,
    fontWeight: '500',
    marginTop: 2,
  },
  identityPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
  },
  stats: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 0,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: FontSize.xl,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    marginTop: 2,
  },
  subscription: {
    backgroundColor: Ink,
    borderRadius: Radius.xl,
    padding: Spacing.four,
    overflow: 'hidden',
  },
  subscriptionGlow: {
    position: 'absolute',
    bottom: -120,
    right: -80,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: Brand,
    opacity: 0.2,
  },
  subscriptionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  crown: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planLabel: {
    color: '#A8A29E',
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  planName: {
    color: '#FFFFFF',
    fontSize: FontSize.xl,
    fontWeight: '800',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  statusText: {
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  daysLeft: {
    color: '#FDBA74',
    fontSize: FontSize.sm,
    fontWeight: '700',
    marginTop: 8,
  },
  editLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: Control.md,
    paddingStart: Spacing.two,
  },
  editText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  listCard: {
    paddingVertical: 0,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 10,
  },
  infoIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  infoValue: {
    fontSize: FontSize.md,
    fontWeight: '600',
    marginTop: 1,
  },
  linkLabel: {
    flex: 1,
    fontSize: FontSize.md,
    fontWeight: '600',
  },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: Ink,
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  version: {
    textAlign: 'center',
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
});
