import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { Button, Card, SectionTitle, TextField } from '@/components/ui';
import { FontSize, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { PASSWORD_RULE, passwordProblem } from '@/services/api';
import { t } from '@/i18n';

// Same rules as the server (server/models/fields.ts and the admin Joi schema).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

type ProfileErrors = Partial<Record<'email' | 'telephone' | 'motDePasse', string>>;
type PasswordErrors = Partial<Record<'current' | 'next' | 'confirm', string>>;

export default function EditProfileScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { resident, updateProfile, changePassword } = useAppState();

  const [email, setEmail] = useState(resident.email);
  const [telephone, setTelephone] = useState(resident.telephone);
  const [motDePasse, setMotDePasse] = useState('');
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

  // The email is what the person signs in with: changing it asks for the password.
  const emailChanged = email.trim().toLowerCase() !== resident.email;

  async function saveProfile() {
    const e: ProfileErrors = {};
    if (!EMAIL_PATTERN.test(email.trim())) e.email = t('Adresse email invalide.');
    if (!PHONE_PATTERN.test(telephone.trim())) e.telephone = t('Format attendu : +213XXXXXXXXX (8 à 15 chiffres).');
    if (emailChanged && !motDePasse) e.motDePasse = t('Entrez votre mot de passe actuel.');
    setErrors(e);
    if (Object.keys(e).length) return;

    setSaving(true);
    setSaveError(null);
    try {
      await updateProfile({ email: email.trim(), telephone: telephone.trim(), motDePasse: emailChanged ? motDePasse : undefined });
      router.back();
    } catch (err) {
      setSaveError(t(err instanceof Error ? err.message : 'Enregistrement impossible.'));
    } finally {
      setSaving(false);
    }
  }

  async function savePassword() {
    const e: PasswordErrors = {};
    if (!current) e.current = t('Entrez votre mot de passe actuel.');
    if (passwordProblem(next)) e.next = t(PASSWORD_RULE);
    else if (next === current) e.next = t('Le nouveau mot de passe doit être différent.');
    if (confirm !== next) e.confirm = t('Les mots de passe ne correspondent pas.');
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
      setPwErrors({ current: t(err instanceof Error ? err.message : 'Modification impossible.') });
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
          <Text reading style={[styles.avatarHint, { color: theme.textSecondary }]}>{t('Ces informations sont visibles par le syndic. Vos voisins voient seulement votre nom et votre logement.')}</Text>
        </View>

        <View>
          <SectionTitle title={t('Informations personnelles')} />
          <Card style={styles.form}>
            <View style={styles.twoCols}>
              <View style={styles.flex}>
                <TextField label={t('Prénom')} value={resident.prenom} editable={false} />
              </View>
              <View style={styles.flex}>
                <TextField label={t('Nom')} value={resident.nom} editable={false} />
              </View>
            </View>
            <TextField label={t('Email')} icon="mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} error={errors.email} />
            {emailChanged && <TextField label={t('Mot de passe actuel')} icon="lock" secure value={motDePasse} onChangeText={setMotDePasse} autoComplete="current-password" maxLength={128} error={errors.motDePasse} />}
            <TextField label={t('Téléphone')} icon="phone" value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" autoComplete="tel" maxLength={16} error={errors.telephone} />
            <Text reading style={[styles.avatarHint, { color: theme.textMuted }]}>{t('Pour corriger votre nom ou votre logement, contactez le syndic.')}</Text>
            {saveError && <Text style={{ color: theme.danger }}>{saveError}</Text>}
            <Button label={t('Enregistrer les modifications')} icon="check" onPress={saveProfile} loading={saving} disabled={!dirty} />
          </Card>
        </View>

        <View>
          <SectionTitle title={t('Sécurité')} />
          <Card style={styles.form}>
            <TextField label={t('Mot de passe actuel')} icon="lock" secure value={current} onChangeText={setCurrent} autoComplete="current-password" maxLength={128} error={pwErrors.current} />
            <TextField label={t('Nouveau mot de passe')} icon="key" secure value={next} onChangeText={setNext} autoComplete="new-password" maxLength={128} error={pwErrors.next} />
            <TextField label={t('Confirmer le mot de passe')} icon="key" secure value={confirm} onChangeText={setConfirm} autoComplete="new-password" maxLength={128} error={pwErrors.confirm} />
            {pwDone && (
              <View style={[styles.success, { backgroundColor: theme.successSoft }]}>
                <Icon name="shield" size={16} color={theme.success} />
                <Text reading style={[styles.successText, { color: theme.success }]}>{t('Mot de passe mis à jour.')}</Text>
              </View>
            )}
            <Button label={t('Mettre à jour le mot de passe')} variant="secondary" onPress={savePassword} loading={pwSaving} />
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
  avatarHint: {
    fontSize: FontSize.sm,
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
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
});
