import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';

import { Text, TextInput } from '@/components/text';
import { Avatar } from '@/components/avatar';
import { CityLogo } from '@/components/city-logo';
import { Icon, type IconName } from '@/components/icon';
import { NotificationBell } from '@/components/notification-bell';
import { PostCard } from '@/components/post-card';
import { DateTimeField } from '@/components/date-time-field';
import { Button, Card, Chip, IconButton, TextField } from '@/components/ui';
import { Control, FontSize, MaxContentWidth, Radius, Spacing, TouchSlop } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { formatDZD } from '@/utils/format';
import { prochainPaiement } from '@/utils/payments';
import { t } from '@/i18n';

type Filter = 'tout' | 'annonces' | 'voisins';

function Highlight({ icon, label, value, tint, href }: { icon: IconName; label: string; value: string; tint: string; href: Href }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.navigate(href)} style={({ pressed }) => [styles.highlight, { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.highlightIcon, { backgroundColor: `${tint}1A` }]}>
        <Icon name={icon} size={18} color={tint} />
      </View>
      <Text style={[styles.highlightLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text numberOfLines={1} style={[styles.highlightValue, { color: theme.text }]}>
        {value}
      </Text>
    </Pressable>
  );
}

// Post photos need an upload endpoint (a phone-local file path is useless to neighbours).
// Until it exists, the photo pickers stay hidden instead of silently dropping the image.
const PHOTO_UPLOAD_AVAILABLE = true;

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { resident, posts, paiements, publishPost, refresh: reload, refreshing, loaded, offlineMessage } = useAppState();
  const [filter, setFilter] = useState<Filter>('tout');
  const [draft, setDraft] = useState('');

  // Photo & Event attachments
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [eventData, setEventData] = useState<{ titre: string; date: string; lieu: string; imageUrl?: string } | null>(null);
  const [eventTitre, setEventTitre] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventLieu, setEventLieu] = useState('');
  const [eventImage, setEventImage] = useState<string | null>(null);

  const visible = posts.filter((p) => filter === 'tout' || (filter === 'annonces' ? p.kind === 'annonce' : p.kind === 'post'));
  const nextDue = prochainPaiement(paiements);

  async function pickImage() {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });
      if (!res.canceled && res.assets && res.assets[0]?.uri) {
        setSelectedImage(res.assets[0].uri);
      }
    } catch (err) {
      console.warn('Erreur sélection photo:', err);
    }
  }

  async function pickEventImage() {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });
      if (!res.canceled && res.assets && res.assets[0]?.uri) {
        setEventImage(res.assets[0].uri);
      }
    } catch (err) {
      console.warn('Erreur sélection image événement:', err);
    }
  }

  function handleSaveEvent() {
    if (!eventTitre.trim()) return;
    setEventData({
      titre: eventTitre.trim(),
      date: eventDate.trim() || 'À venir',
      lieu: eventLieu.trim() || 'Résidence',
      imageUrl: eventImage || undefined,
    });
    setEventTitre('');
    setEventDate('');
    setEventLieu('');
    setEventImage(null);
    setShowEventModal(false);
  }

  async function publish() {
    const text = draft.trim();
    if ((!text && !selectedImage && !eventData) || publishing) return;
    const saved = { text, eventData, selectedImage };
    setPublishing(true);
    try {
      await publishPost(text || (saved.eventData ? `Événement : ${saved.eventData.titre}` : "📷"), {
        imageUrl: saved.selectedImage ?? undefined,
        event: saved.eventData ?? undefined,
      });
      setDraft("");
      setSelectedImage(null);
      setEventData(null);
      setFilter("tout");
    } catch (err) {
      // Nothing typed or picked is lost: the composer keeps it for another try.
      Alert.alert(t('Publication impossible'), t(err instanceof Error ? err.message : 'Réessayez plus tard.'));
    } finally {
      setPublishing(false);
    }
  }

  function refresh() {
    void reload();
  }

  const residenceName = resident.logement?.residence || t('Ma Résidence');

  const canPublish = !publishing && Boolean(draft.trim() || selectedImage || eventData);

  const header = (
    <View style={styles.headerBlock}>
      {offlineMessage && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.md, backgroundColor: theme.warningSoft }}>
          <Icon name="info" size={16} color={theme.warning} />
          <Text reading style={{ flex: 1, fontSize: FontSize.sm, color: theme.warning }}>{offlineMessage}</Text>
        </View>
      )}
      <View style={styles.topBar}>
        <View style={styles.brand}>
          <CityLogo size={38} />
          <View>
            <Text style={[styles.brandName, { color: theme.text }]}>City</Text>
            <Text style={[styles.brandSub, { color: theme.textSecondary }]}>{residenceName}</Text>
          </View>
        </View>
        <NotificationBell />
      </View>

      <View>
        <Text style={[styles.greeting, { color: theme.text }]}>{t('Bonjour {0} 👋', resident.prenom)}</Text>
        <Text style={[styles.greetingSub, { color: theme.textSecondary }]}>{t('Quoi de neuf dans la résidence aujourd’hui ?')}</Text>
      </View>

      <Card style={styles.composer}>
        <View style={styles.composerRow}>
          <Avatar person={resident} size={40} />
          <TextInput
            accessibilityLabel={t('Partagez quelque chose avec vos voisins…')}
            value={draft}
            onChangeText={setDraft}
            placeholder={t('Partagez quelque chose avec vos voisins…')}
            placeholderTextColor={theme.textMuted}
            multiline
            maxLength={1000}
            style={[styles.composerInput, { color: theme.text }]}
          />
        </View>

        {/* Selected Image Attachment Preview */}
        {selectedImage && (
          <View style={styles.attachmentRow}>
            <View style={styles.imagePreviewWrap}>
              <Image source={{ uri: selectedImage }} style={styles.previewThumb} contentFit="cover" />
              <Pressable
                accessibilityLabel={t('Supprimer la photo')}
                onPress={() => setSelectedImage(null)}
                style={styles.removeBadge}
                hitSlop={10}
              >
                <Icon name="close" size={14} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}

        {/* Selected Event Preview */}
        {eventData && (
          <View style={styles.attachmentRow}>
            <View style={[styles.eventBadge, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
              <View style={[styles.eventIconWrap, { backgroundColor: theme.brandSoft }]}>
                <Icon name="calendar" size={16} color={theme.brand} />
              </View>
              <View style={styles.eventBadgeText}>
                <Text numberOfLines={1} style={[styles.eventBadgeTitle, { color: theme.text }]}>
                  {eventData.titre}
                </Text>
                <Text numberOfLines={1} style={[styles.eventBadgeSub, { color: theme.textSecondary }]}>
                  {eventData.date} · {eventData.lieu}
                </Text>
              </View>
              <IconButton icon="close" label={t("Retirer l'événement")} onPress={() => setEventData(null)} />
            </View>
          </View>
        )}

        <View style={[styles.composerActions, { borderColor: theme.border }]}>
          <View style={styles.composerTools}>
            {PHOTO_UPLOAD_AVAILABLE && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Ajouter une photo')}
                onPress={pickImage}
                style={styles.tool}
                hitSlop={TouchSlop}
              >
                <Icon name="image" size={18} color={theme.success} />
                <Text style={[styles.toolLabel, { color: theme.textSecondary }]}>{t('Photo')}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Créer un événement')}
              onPress={() => setShowEventModal(true)}
              style={styles.tool}
              hitSlop={TouchSlop}
            >
              <Icon name="calendar" size={18} color={theme.brand} />
              <Text style={[styles.toolLabel, { color: theme.textSecondary }]}>{t('Événement')}</Text>
            </Pressable>
          </View>
          <Button size="md" variant="brand" label={publishing ? t('Envoi…') : t('Publier')} onPress={() => void publish()} disabled={!canPublish} style={styles.publish} />
        </View>
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.highlights}>
        {nextDue && <Highlight icon="receipt" label={t('Prochain paiement')} value={formatDZD(nextDue.montant)} tint={theme.warning} href="/payments" />}
        <Highlight icon="wrench" label={t('Un problème ?')} value={t('Signaler')} tint={theme.danger} href="/signaler" />
        <Highlight icon="chat" label={t('Discussion')} value={t('Résidents')} tint={theme.success} href="/chat" />
        <Highlight icon="premium" label={t('Espace')} value={resident.logement?.appartement ? t('Appt {0}', resident.logement.appartement) : t('Résident')} tint={theme.brand} href="/profile" />
      </ScrollView>

      <View style={styles.filters}>
        <Chip label={t('Tout')} active={filter === 'tout'} onPress={() => setFilter('tout')} />
        <Chip label={t('Annonces')} active={filter === 'annonces'} onPress={() => setFilter('annonces')} count={posts.filter((p) => p.kind === 'annonce').length || undefined} />
        <Chip label={t('Voisins')} active={filter === 'voisins'} onPress={() => setFilter('voisins')} />
      </View>
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlatList
        data={visible}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PostCard post={item} residence={residenceName} />}
        ListHeaderComponent={header}
        ListEmptyComponent={!loaded ? <ActivityIndicator color={theme.brand} accessibilityLabel={t('Chargement…')} /> :
          <Card style={styles.emptyCard}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>{t('Aucune publication pour le moment')}</Text>
            <Text reading style={[styles.emptySub, { color: theme.textSecondary }]}>
              {t('Les alertes du syndic et les messages de vos voisins s’afficheront directement ici.')}
            </Text>
          </Card>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.two }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.brand} colors={[theme.brand]} />}
      />

      {/* Event Creation Modal */}
      <Modal
        visible={showEventModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEventModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { backgroundColor: theme.card, borderColor: theme.border, maxHeight: '88%' }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
              <View style={styles.modalHeader}>
                <View style={[styles.modalIconWrap, { backgroundColor: theme.brandSoft }]}>
                  <Icon name="calendar" size={22} color={theme.brand} />
                </View>
                <View style={styles.modalHeaderText}>
                  <Text style={[styles.modalTitle, { color: theme.text }]}>{t('Créer un Événement')}</Text>
                  <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
                    {t('Activité ou rencontre pour les résidents')}
                  </Text>
                </View>
                <IconButton icon="close" label={t('Fermer')} onPress={() => setShowEventModal(false)} />
              </View>

              <View style={styles.modalBody}>
                <TextField label={t("Titre de l'événement *")} value={eventTitre} onChangeText={setEventTitre} placeholder={t('Ex: Goûter des enfants, Tournoi de foot...')} maxLength={120} />
                <DateTimeField label={t('Date et heure')} value={eventDate} onChange={setEventDate} />
                <TextField label={t('Lieu')} icon="location" value={eventLieu} onChangeText={setEventLieu} placeholder={t('Ex: Jardin central, Hall Bâtiment A...')} maxLength={120} />

                {/* Event Image Picker */}
                <View style={styles.inputGroup}>
                  <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>{t('Photo / Affiche (optionnel)')}</Text>
                  {eventImage ? (
                    <View style={styles.eventImagePreviewRow}>
                      <Image source={{ uri: eventImage }} style={styles.eventPreviewImg} contentFit="cover" />
                      <Button size="md" variant="danger" icon="trash" label={t('Supprimer')} onPress={() => setEventImage(null)} />
                    </View>
                  ) : PHOTO_UPLOAD_AVAILABLE ? (
                    <Button variant="secondary" icon="image" label={t('Choisir une affiche / photo')} onPress={() => void pickEventImage()} />
                  ) : null}
                </View>
              </View>

              <View style={styles.modalActions}>
                <Button variant="secondary" label={t('Annuler')} onPress={() => setShowEventModal(false)} style={styles.modalCancel} />
                <Button variant="brand" label={t('Ajouter')} onPress={handleSaveEvent} disabled={!eventTitre.trim()} style={styles.modalConfirm} />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  headerBlock: {
    gap: Spacing.three,
    marginBottom: Spacing.three,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandName: {
    fontSize: FontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandSub: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  greeting: {
    fontSize: FontSize.xxl,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  greetingSub: {
    fontSize: FontSize.sm,
    marginTop: 2,
  },
  composer: {
    padding: 0,
  },
  composerRow: {
    flexDirection: 'row',
    gap: 12,
    padding: Spacing.three,
    paddingBottom: 12,
  },
  composerInput: {
    flex: 1,
    fontSize: FontSize.md,
    minWidth: 0,
    minHeight: Control.md,
    maxHeight: 140,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  composerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerTools: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Control.md,
    gap: 6,
  },
  toolLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  publish: {
    borderRadius: Radius.full,
  },
  highlights: {
    gap: 10,
  },
  highlight: {
    width: 150,
    padding: 14,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  highlightIcon: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  highlightLabel: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  highlightValue: {
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  separator: {
    height: Spacing.three,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: Spacing.five,
  },
  emptyCard: {
    padding: Spacing.four,
    alignItems: 'center',
    textAlign: 'center',
    gap: 6,
    marginVertical: Spacing.two,
  },
  emptyTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: FontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  attachmentRow: {
    paddingHorizontal: Spacing.three,
    paddingBottom: 10,
  },
  imagePreviewWrap: {
    position: 'relative',
    width: 90,
    height: 90,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  previewThumb: {
    width: '100%',
    height: '100%',
  },
  removeBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  eventIconWrap: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventBadgeText: {
    flex: 1,
    minWidth: 0,
  },
  eventBadgeTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  eventBadgeSub: {
    fontSize: FontSize.xs,
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: Spacing.three,
  },
  modalIconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderText: {
    flex: 1,
  },
  modalTitle: {
    fontSize: FontSize.lg,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: FontSize.xs,
    marginTop: 2,
  },
  modalBody: {
    gap: Spacing.three,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  eventImagePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  eventPreviewImg: {
    width: 60,
    height: 60,
    borderRadius: Radius.md,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  modalCancel: {
    flex: 1,
    paddingHorizontal: Spacing.two,
  },
  modalConfirm: {
    flex: 1,
    paddingHorizontal: Spacing.two,
  },
});
