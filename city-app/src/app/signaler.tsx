import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button, TextField } from '@/components/ui';
import { Control, FontSize, Radius, Spacing } from '@/constants/theme';
import { describeError, useAppState, type Incident } from '@/context/app-state';
import { t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';

const PRIORITES: { value: Incident['priorite']; label: string; hint: string }[] = [
  { value: 'Basse', label: 'Peut attendre', hint: 'Gêne mineure' },
  { value: 'Moyenne', label: 'À traiter', hint: 'Dans les jours qui viennent' },
  { value: 'Haute', label: 'Urgent', hint: 'Danger, fuite, panne totale' },
];

// A resident reports a problem; the syndic's team is notified immediately and the resident
// receives a notification at each status change.
export default function SignalerScreen() {
  const theme = useTheme();
  const { resident, reportIncident } = useAppState();
  const [titre, setTitre] = useState('');
  const [description, setDescription] = useState('');
  const [lieu, setLieu] = useState('');
  const [priorite, setPriorite] = useState<Incident['priorite']>('Moyenne');
  const [partiesCommunes, setPartiesCommunes] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function addPhoto(source: 'camera' | 'library') {
    setError(null);
    try {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        return setError(t('Autorisez l’appareil photo dans les réglages du téléphone.'));
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
      const res = await (source === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
      if (!res.canceled && res.assets[0]) setPhoto(res.assets[0].uri);
    } catch (err) {
      setError(describeError(err));
    }
  }

  async function submit() {
    setError(null);
    if (titre.trim().length < 3) return setError(t('Décrivez le problème en quelques mots (3 caractères minimum).'));
    setSending(true);
    try {
      await reportIncident({ titre: titre.trim(), description: description.trim(), lieu: lieu.trim(), priorite, partiesCommunes, photoUri: photo ?? undefined });
      router.replace('/signalements');
    } catch (err) {
      setError(t(err instanceof Error ? err.message : 'Envoi impossible.'));
      setSending(false);
    }
  }

  const defaultLieu = resident.logement?.batiment ? [resident.logement.batiment, resident.logement.appartement && t('Appt {0}', resident.logement.appartement)].filter(Boolean).join(' · ') : t('Résidence');

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text reading style={[styles.intro, { color: theme.textSecondary }]}>{t('Le syndic est prévenu immédiatement. Vous serez notifié à chaque étape du traitement.')}</Text>

        <TextField label={t('Quel est le problème ?')} icon="wrench" value={titre} onChangeText={setTitre} placeholder={t("Ex : fuite d'eau dans la cage d'escalier")} maxLength={200} />
        <TextField label={t('Détails (facultatif)')} icon="edit" value={description} onChangeText={setDescription} placeholder={t('Depuis quand, ce que vous avez constaté…')} multiline maxLength={2000} />
        <TextField label={t('Où ? (facultatif)')} icon="location" value={lieu} onChangeText={setLieu} placeholder={defaultLieu} maxLength={200} />

        <Text style={[styles.label, { color: theme.textSecondary }]}>{t('Urgence')}</Text>
        <View style={styles.priorities}>
          {PRIORITES.map((p) => {
            const active = p.value === priorite;
            return (
              <Pressable
                key={p.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setPriorite(p.value)}
                style={[styles.priority, { borderColor: active ? theme.brand : theme.border, backgroundColor: active ? theme.brandSoft : theme.card }]}>
                <View style={styles.priorityText}>
                  <Text style={[styles.priorityLabel, { color: active ? theme.brandText : theme.text }]}>{t(p.label)}</Text>
                  <Text reading style={[styles.priorityHint, { color: theme.textSecondary }]}>{t(p.hint)}</Text>
                </View>
                {active && <Icon name="check" size={20} color={theme.brandText} />}
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.row, { borderColor: theme.border, backgroundColor: theme.card }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>{t('Parties communes de la résidence')}</Text>
            <Text reading style={[styles.rowHint, { color: theme.textMuted }]}>{t('Parking, jardin, entrée principale… (pas seulement votre bâtiment)')}</Text>
          </View>
          <Switch value={partiesCommunes} onValueChange={setPartiesCommunes} trackColor={{ true: theme.brand, false: theme.backgroundSelected }} hitSlop={12} accessibilityLabel={t('Parties communes de la résidence')} />
        </View>

        <View style={styles.photo}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>{t('Photo (facultatif)')}</Text>
          {photo ? (
            <View style={styles.preview}>
              <Image source={{ uri: photo }} style={styles.image} contentFit="cover" accessibilityLabel={t('Photo du problème')} />
              <Button label={t('Supprimer la photo')} icon="trash" variant="secondary" onPress={() => setPhoto(null)} />
            </View>
          ) : (
            <View style={styles.photoButtons}>
              {Platform.OS !== 'web' && <Button label={t('Prendre une photo')} icon="camera" variant="secondary" onPress={() => void addPhoto('camera')} style={styles.photoButton} />}
              <Button label={t('Choisir une photo')} icon="image" variant="secondary" onPress={() => void addPhoto('library')} style={styles.photoButton} />
            </View>
          )}
        </View>

        {error && (
          <View style={[styles.error, { backgroundColor: theme.dangerSoft }]} accessibilityLiveRegion="polite">
            <Icon name="error" size={16} color={theme.danger} />
            <Text reading style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          </View>
        )}

        <Button label={t('Envoyer le signalement')} icon="send" onPress={submit} loading={sending} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: 800, alignSelf: 'center' },
  intro: { fontSize: FontSize.sm, lineHeight: 20 },
  label: { fontSize: FontSize.sm, fontWeight: '600' },
  priorities: { gap: Spacing.two },
  // One choice per line: three columns are too narrow on small phones.
  priority: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.three, paddingVertical: 10, minHeight: Control.lg },
  priorityText: { flex: 1, gap: 2 },
  priorityLabel: { fontSize: FontSize.md, fontWeight: '700' },
  priorityHint: { fontSize: FontSize.xs },
  photo: { gap: Spacing.two },
  photoButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  photoButton: { flexGrow: 1, paddingHorizontal: Spacing.three },
  preview: { gap: Spacing.two },
  image: { width: '100%', height: 200, borderRadius: Radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.three },
  rowTitle: { fontSize: FontSize.md, fontWeight: '600' },
  rowHint: { fontSize: FontSize.xs, marginTop: 2 },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.md, padding: Spacing.three },
  errorText: { flex: 1, fontSize: FontSize.sm },
});
