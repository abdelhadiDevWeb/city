import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAppState, type Incident } from '@/context/app-state';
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
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit() {
    setError(null);
    if (titre.trim().length < 3) return setError('Décrivez le problème en quelques mots (3 caractères minimum).');
    setSending(true);
    try {
      await reportIncident({ titre: titre.trim(), description: description.trim(), lieu: lieu.trim(), priorite, partiesCommunes });
      router.replace('/signalements');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
      setSending(false);
    }
  }

  const defaultLieu = resident.logement?.batiment ? `Bâtiment ${resident.logement.batiment}${resident.logement.appartement ? `, appt ${resident.logement.appartement}` : ''}` : 'Résidence';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.intro, { color: theme.textSecondary }]}>Le syndic est prévenu immédiatement. Vous serez notifié à chaque étape du traitement.</Text>

        <TextField label="Quel est le problème ?" icon="wrench" value={titre} onChangeText={setTitre} placeholder="Ex : fuite d'eau dans la cage d'escalier" maxLength={200} />
        <TextField label="Détails (facultatif)" icon="edit" value={description} onChangeText={setDescription} placeholder="Depuis quand, ce que vous avez constaté…" multiline maxLength={2000} />
        <TextField label="Où ? (facultatif)" icon="location" value={lieu} onChangeText={setLieu} placeholder={defaultLieu} maxLength={200} />

        <Text style={[styles.label, { color: theme.textSecondary }]}>Urgence</Text>
        <View style={styles.priorities}>
          {PRIORITES.map((p) => {
            const active = p.value === priorite;
            return (
              <Pressable
                key={p.value}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setPriorite(p.value)}
                style={[styles.priority, { borderColor: active ? theme.brand : theme.border, backgroundColor: active ? theme.brand + '14' : theme.card }]}>
                <Text style={[styles.priorityLabel, { color: active ? theme.brand : theme.text }]}>{p.label}</Text>
                <Text style={[styles.priorityHint, { color: theme.textMuted }]}>{p.hint}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.row, { borderColor: theme.border, backgroundColor: theme.card }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Parties communes de la résidence</Text>
            <Text style={[styles.rowHint, { color: theme.textMuted }]}>Parking, jardin, entrée principale… (pas seulement votre bâtiment)</Text>
          </View>
          <Switch value={partiesCommunes} onValueChange={setPartiesCommunes} accessibilityLabel="Parties communes de la résidence" />
        </View>

        {error && (
          <View style={[styles.error, { backgroundColor: theme.dangerSoft }]} accessibilityLiveRegion="polite">
            <Icon name="error" size={16} color={theme.danger} />
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          </View>
        )}

        <Button label="Envoyer le signalement" icon="send" onPress={submit} loading={sending} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three },
  intro: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600' },
  priorities: { flexDirection: 'row', gap: Spacing.two },
  priority: { flex: 1, borderWidth: 1.5, borderRadius: 14, padding: Spacing.three, gap: 2, minHeight: 64 },
  priorityLabel: { fontSize: 14, fontWeight: '700' },
  priorityHint: { fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: 14, padding: Spacing.three },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowHint: { fontSize: 12, marginTop: 2 },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: 12, padding: Spacing.three },
  errorText: { flex: 1, fontSize: 14 },
});
