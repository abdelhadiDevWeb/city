import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { Button, Card, SectionTitle, TextField } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { PASSWORD_RULE, passwordProblem } from '@/services/api';

// Same rules as the server (server/models/fields.ts and the admin Joi schema).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

type ProfileErrors = Partial<Record<'prenom' | 'nom' | 'email' | 'telephone', string>>;
type PasswordErrors = Partial<Record<'current' | 'next' | 'confirm', string>>;

export default function EditProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { resident, updateProfile, changePassword } = useAppState();

  const [email, setEmail] = useState(resident.email);
  const [telephone, setTelephone] = useState(resident.telephone);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwErrors, setPwErrors] = useState<PasswordErrors>({});
  const [pwSaving, setPwSaving] = useState(false);
  const [pwDone, setPwDone] = useState(false);

  // Name and flat are managed by the syndic; residents update how to reach them.
  const dirty = email !== resident.email || telephone !== resident.telephone;

  async function saveProfile() {
    const e: ProfileErrors = {};
    if (!EMAIL_PATTERN.test(email.trim())) e.email = 'Adresse email invalide.';
    if (!PHONE_PATTERN.test(telephone.trim())) e.telephone = 'Format attendu : +213XXXXXXXXX (8 à 15 chiffres).';
    setErrors(e);
    if (Object.keys(e).length) return;

    setSaving(true);
    setSaveError(null);
    try {
      await updateProfile({ email: email.trim(), telephone: telephone.trim() });
      router.back();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  async function savePassword() {
    const e: PasswordErrors = {};
    if (!current) e.current = 'Entrez votre mot de passe actuel.';
    if (passwordProblem(next)) e.next = PASSWORD_RULE;
    else if (next === current) e.next = 'Le nouveau mot de passe doit être différent.';
    if (confirm !== next) e.confirm = 'Les mots de passe ne correspondent pas.';
    setPwErrors(e);
    setPwDone(false);
    if (Object.keys(e).length) return;

    setPwSaving(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setPwDone(true);
    } catch (err) {
      setPwErrors({ current: err instanceof Error ? err.message : "Modification impossible." });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarBlock}>
          <View>
            <Avatar person={{ id: resident.id, prenom: resident.prenom, nom: resident.nom }} size={88} />
          </View>
          <Text style={[styles.avatarHint, { color: theme.textSecondary }]}>Ces informations sont visibles par le syndic et vos voisins.</Text>
        </View>

        <View>
          <SectionTitle title="Informations personnelles" />
          <Card style={styles.form}>
            <View style={styles.twoCols}>
              <View style={styles.flex}>
                <TextField label="Prénom" value={resident.prenom} editable={false} />
              </View>
              <View style={styles.flex}>
                <TextField label="Nom" value={resident.nom} editable={false} />
              </View>
            </View>
            <TextField label="Email" icon="mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} error={errors.email} />
            <TextField label="Téléphone" icon="phone" value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" autoComplete="tel" maxLength={16} error={errors.telephone} />
            <Text style={[styles.avatarHint, { color: theme.textMuted }]}>Pour corriger votre nom ou votre logement, contactez le syndic.</Text>
            {saveError && <Text style={{ color: theme.danger }}>{saveError}</Text>}
            <Button label="Enregistrer les modifications" icon="check" onPress={saveProfile} loading={saving} disabled={!dirty} />
          </Card>
        </View>

        <View>
          <SectionTitle title="Sécurité" />
          <Card style={styles.form}>
            <TextField label="Mot de passe actuel" icon="lock" secure value={current} onChangeText={setCurrent} autoComplete="current-password" maxLength={128} error={pwErrors.current} />
            <TextField label="Nouveau mot de passe" icon="key" secure value={next} onChangeText={setNext} autoComplete="new-password" maxLength={128} error={pwErrors.next} />
            <TextField label="Confirmer le mot de passe" icon="key" secure value={confirm} onChangeText={setConfirm} autoComplete="new-password" maxLength={128} error={pwErrors.confirm} />
            {pwDone && (
              <View style={[styles.success, { backgroundColor: theme.successSoft }]}>
                <Icon name="shield" size={16} color={theme.success} />
                <Text style={[styles.successText, { color: theme.success }]}>Mot de passe mis à jour.</Text>
              </View>
            )}
            <Button label="Mettre à jour le mot de passe" variant="secondary" onPress={savePassword} loading={pwSaving} />
          </Card>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    gap: Spacing.three,
    padding: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  avatarBlock: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: Spacing.two,
  },
  cameraButton: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHint: {
    fontSize: 13,
    textAlign: 'center',
  },
  form: {
    gap: Spacing.three,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 12,
  },
  success: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: Radius.md,
  },
  successText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
