import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { Button, TextField } from '@/components/ui';
import { FontSize, Radius, Spacing } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { PASSWORD_RULE, passwordProblem } from '@/services/api';
import { t } from '@/i18n';

// First login: the account was created with a password the syndic knows, so it must be replaced
// before anything else. The app opens as soon as it is changed.
export default function ChangePasswordScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { resident, changePassword, signOut } = useAppState();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    const problem = passwordProblem(next);
    if (problem) return setError(t(problem));
    if (next !== confirm) return setError(t('Les deux mots de passe ne correspondent pas.'));
    setSaving(true);
    try {
      await changePassword(current, next);
    } catch (err) {
      setError(t(err instanceof Error ? err.message : 'Modification impossible.'));
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.five, paddingBottom: insets.bottom + Spacing.four }]} keyboardShouldPersistTaps="handled">
        <View style={[styles.badge, { backgroundColor: theme.brand + '1A' }]}>
          <Icon name="key" size={26} color={theme.brand} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>{t('Bienvenue {0} !', resident.prenom)}</Text>
        <Text reading style={[styles.subtitle, { color: theme.textSecondary }]}>
          {t('Votre compte a été créé avec un mot de passe temporaire. Choisissez maintenant un mot de passe que vous seul connaissez.')}
        </Text>

        <View style={styles.form}>
          <TextField label={t('Mot de passe temporaire')} icon="lock" secure value={current} onChangeText={setCurrent} autoComplete="current-password" textContentType="password" />
          <TextField label={t('Nouveau mot de passe')} icon="key" secure value={next} onChangeText={setNext} autoComplete="new-password" textContentType="newPassword" />
          <Text reading style={[styles.hint, { color: theme.textMuted }]}>{t(PASSWORD_RULE)}</Text>
          <TextField label={t('Confirmer le mot de passe')} icon="key" secure value={confirm} onChangeText={setConfirm} onSubmitEditing={submit} returnKeyType="go" />
          {error && (
            <View style={[styles.error, { backgroundColor: theme.dangerSoft }]} accessibilityLiveRegion="polite">
              <Icon name="error" size={16} color={theme.danger} />
              <Text reading style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            </View>
          )}
          <Button label={t('Enregistrer et continuer')} onPress={submit} loading={saving} />
          <Button label={t('Se déconnecter')} variant="secondary" icon="logout" onPress={() => void signOut()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  badge: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  title: { fontSize: FontSize.xxl, fontWeight: '800' },
  subtitle: { fontSize: FontSize.md, lineHeight: 24 },
  form: { marginTop: Spacing.four, gap: Spacing.three },
  hint: { fontSize: FontSize.xs, marginTop: -Spacing.two },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.md, padding: Spacing.three },
  errorText: { flex: 1, fontSize: FontSize.sm },
});
