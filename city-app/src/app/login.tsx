import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { CityLogo } from '@/components/city-logo';
import { LanguageSwitch } from '@/components/language-switch';
import { Icon } from '@/components/icon';
import { Button, TextField } from '@/components/ui';
import { Brand, FontSize, Ink, Radius, Spacing, Control } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import {
  DEFAULT_HOST_IP,
  DEFAULT_SERVER_URL,
  getSocketUrl,
  loadSavedServerUrl,
  setCustomServerUrl,
  testServerConnection,
} from '@/utils/socket';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SKYLINE = [46, 78, 58, 110, 70, 50, 96, 64, 124, 82, 56, 100, 72, 60, 88];

// Choosing the server address is a developer tool: residents always use the production server.
const SHOW_SERVER_SETTINGS = __DEV__;

export default function LoginScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useAppState();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Server configuration modal state
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [activeServerUrl, setActiveServerUrl] = useState(getSocketUrl());
  const [serverInput, setServerInput] = useState(activeServerUrl);
  const [testingServer, setTestingServer] = useState(false);
  const [testStatus, setTestStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    loadSavedServerUrl().then((url) => {
      setActiveServerUrl(url);
      setServerInput(url);
    });
  }, []);

  async function submit() {
    setGeneralError(null);
    const next: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) next.email = t('Entrez une adresse email valide.');
    if (!password) next.password = t('Entrez votre mot de passe.');
    setErrors(next);
    if (next.email || next.password) return;

    setSubmitting(true);
    try {
      // Navigation follows the session state (root layout guards): the app, or the
      // first-login password screen.
      await signIn(email, password);
    } catch (err) {
      setGeneralError(t(err instanceof Error ? err.message : 'Identifiants incorrects.'));
    } finally {
      setSubmitting(false);
    }
  }

  const isConnectionError =
    Boolean(generalError) &&
    (generalError?.toLowerCase().includes('serveur') ||
      generalError?.toLowerCase().includes('connexion') ||
      generalError?.toLowerCase().includes('délai') ||
      generalError?.toLowerCase().includes('network'));

  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: Ink }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={[styles.hero, { paddingTop: insets.top + Spacing.four }]}>
          <View style={styles.glow} />
          <View style={styles.brandRow}>
            <CityLogo size={44} inverted />
            <Text style={styles.brandName}>City Connect</Text>
          </View>
          <Text style={styles.headline}>{t('Votre résidence,\nconnectée.')}</Text>
          <Text style={styles.subline}>{t('Annonces du syndic, discussions entre voisins et paiements des charges au même endroit.')}</Text>

          <View style={styles.skyline}>
            {SKYLINE.map((height, i) => (
              <View key={i} style={[styles.building, { height: height * 0.68, opacity: i % 3 === 1 ? 1 : 0.55 }]}>
                {i % 2 === 0 && <View style={styles.window} />}
              </View>
            ))}
          </View>
        </View>

        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: insets.bottom + Spacing.four }]}>
          <View style={{ marginBottom: Spacing.three }}>
            <LanguageSwitch />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>{t('Connexion')}</Text>
          <Text reading style={[styles.subtitle, { color: theme.textSecondary }]}>{t('Connectez-vous avec le compte fourni par votre syndic.')}</Text>

          <View style={styles.form}>
            {generalError && (
              <View style={styles.errorContainer}>
                <View style={styles.errorBanner}>
                  <Icon name="error" size={18} color="#DC2626" />
                  <Text reading style={styles.errorBannerText}>{t(generalError)}</Text>
                </View>
                {SHOW_SERVER_SETTINGS && isConnectionError && (
                  <Pressable
                    style={styles.serverFixButton}
                    onPress={() => {
                      setServerInput(activeServerUrl);
                      setTestStatus(null);
                      setServerModalVisible(true);
                    }}>
                    <Text style={styles.serverFixButtonText}>⚙️ Changer l&apos;adresse du serveur</Text>
                  </Pressable>
                )}
              </View>
            )}
            <TextField
              label={t('Adresse email')}
              icon="mail"
              value={email}
              onChangeText={setEmail}
              placeholder="vous@email.dz"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              maxLength={254}
              error={errors.email}
            />
            <TextField
              label={t('Mot de passe')}
              icon="lock"
              secure
              value={password}
              onChangeText={setPassword}
              placeholder={t('Votre mot de passe')}
              autoComplete="current-password"
              maxLength={128}
              onSubmitEditing={submit}
              returnKeyType="go"
              error={errors.password}
            />

            <Pressable
              onPress={() =>
                Alert.alert(
                  t('Mot de passe oublié'),
                  t('Demandez au syndic de votre résidence : il peut vous générer un nouveau mot de passe à usage unique depuis son tableau de bord.'),
                )
              }
              accessibilityRole="button"
              style={styles.forgot}>
              <Text style={[styles.link, { color: theme.brandText }]}>{t('Mot de passe oublié ?')}</Text>
            </Pressable>

            <Button label={submitting ? t('Connexion…') : t('Se connecter')} onPress={submit} loading={submitting} />
          </View>

          <Text reading style={[styles.footnote, { color: theme.textMuted }]}>
            {t('Pas encore de compte ? Votre syndic crée votre accès résident.')}
          </Text>

          {/* Server Config Badge */}
          {SHOW_SERVER_SETTINGS && (
          <Pressable
            style={styles.serverBadge}
            onPress={() => {
              setServerInput(activeServerUrl);
              setTestStatus(null);
              setServerModalVisible(true);
            }}>
            <Icon name="location" size={13} color={theme.textMuted} />
            <Text style={[styles.serverBadgeText, { color: theme.textMuted }]}>
              Serveur : <Text style={{ color: theme.brandText, fontWeight: '700' }}>{activeServerUrl}</Text>
            </Text>
            <Text style={[styles.serverBadgeAction, { color: theme.brand }]}>{t('Modifier')}</Text>
          </Pressable>
          )}
        </View>
      </ScrollView>

      {/* Server Config Modal */}
      <Modal
        visible={serverModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setServerModalVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <Icon name="shield" size={20} color={theme.brand} />
                <Text style={[styles.modalTitle, { color: theme.text }]}>Adresse du serveur</Text>
              </View>
              <Pressable
                onPress={() => setServerModalVisible(false)}
                hitSlop={10}
                style={styles.modalCloseButton}>
                <Icon name="close" size={18} color={theme.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.modalDescription, { color: theme.textSecondary }]}>
              Indiquez l&apos;adresse IP de votre ordinateur (sur le même Wi-Fi) ou votre URL de serveur backend.
            </Text>

            <TextField
              label="URL du serveur"
              value={serverInput}
              onChangeText={(txt) => {
                setServerInput(txt);
                setTestStatus(null);
              }}
              placeholder={DEFAULT_SERVER_URL}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.quickPresets}>
              <Text style={[styles.presetsLabel, { color: theme.textMuted }]}>Raccourcis :</Text>
              <Pressable
                style={[styles.presetChip, { borderColor: theme.border }]}
                onPress={() => {
                  setServerInput(DEFAULT_SERVER_URL);
                  setTestStatus(null);
                }}>
                <Text style={[styles.presetChipText, { color: theme.brand }]}>Mon PC ({DEFAULT_HOST_IP})</Text>
              </Pressable>
              <Pressable
                style={[styles.presetChip, { borderColor: theme.border }]}
                onPress={() => {
                  setServerInput('http://10.0.2.2:4000');
                  setTestStatus(null);
                }}>
                <Text style={[styles.presetChipText, { color: theme.textSecondary }]}>Émulateur (10.0.2.2)</Text>
              </Pressable>
            </View>

            {testStatus && (
              <View
                style={[
                  styles.testStatusBox,
                  {
                    backgroundColor: testStatus.ok ? '#ECFDF5' : '#FEF2F2',
                    borderColor: testStatus.ok ? '#A7F3D0' : '#FECACA',
                  },
                ]}>
                <Icon
                  name={testStatus.ok ? 'check' : 'error'}
                  size={16}
                  color={testStatus.ok ? '#059669' : '#DC2626'}
                />
                <Text
                  style={[
                    styles.testStatusText,
                    { color: testStatus.ok ? '#065F46' : '#991B1B' },
                  ]}>
                  {testStatus.message}
                </Text>
              </View>
            )}

            <View style={styles.modalButtons}>
              <Button
                variant="secondary"
                label={testingServer ? 'Test…' : 'Tester'}
                onPress={async () => {
                  setTestingServer(true);
                  setTestStatus(null);
                  try {
                    const res = await testServerConnection(serverInput);
                    setTestStatus(res);
                  } finally {
                    setTestingServer(false);
                  }
                }}
                loading={testingServer}
                style={{ flex: 1 }}
              />
              <Button
                variant="brand"
                label="Enregistrer"
                onPress={async () => {
                  const saved = await setCustomServerUrl(serverInput);
                  setActiveServerUrl(saved);
                  setGeneralError(null);
                  setServerModalVisible(false);
                  Alert.alert('Serveur configuré', `L'application est connectée à :\n${saved}`);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
  },
  hero: {
    paddingHorizontal: Spacing.four,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    top: -120,
    right: -140,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: Brand,
    opacity: 0.16,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: FontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  headline: {
    color: '#FFFFFF',
    fontSize: FontSize.display,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -1,
    marginTop: Spacing.four,
  },
  subline: {
    color: '#A8A29E',
    fontSize: FontSize.md,
    lineHeight: 24,
    marginTop: Spacing.two,
    maxWidth: 340,
  },
  skyline: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    height: 88,
    marginTop: Spacing.four,
    marginHorizontal: -Spacing.four,
  },
  building: {
    flex: 1,
    backgroundColor: Brand,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    alignItems: 'center',
    paddingTop: 10,
  },
  window: {
    width: 6,
    height: 8,
    borderRadius: 1,
    backgroundColor: Ink,
    opacity: 0.5,
  },
  sheet: {
    flex: 1,
    marginTop: -Radius.xl,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
  },
  title: {
    fontSize: FontSize.xxl,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: FontSize.sm,
    marginTop: 4,
  },
  form: {
    gap: Spacing.three,
    marginTop: Spacing.four,
  },
  errorContainer: {
    gap: 8,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.md,
  },
  errorBannerText: {
    flex: 1,
    color: '#991B1B',
    fontSize: FontSize.sm,
    fontWeight: '600',
    lineHeight: 20,
  },
  serverFixButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  serverFixButtonText: {
    color: '#92400E',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  forgot: {
    alignSelf: 'flex-end',
    justifyContent: 'center',
    minHeight: Control.md,
    marginVertical: -Spacing.two,
  },
  link: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  footnote: {
    fontSize: FontSize.xs,
    textAlign: 'center',
    marginTop: Spacing.four,
  },
  serverBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.three,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: Radius.sm,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  serverBadgeText: {
    fontSize: FontSize.xs,
  },
  serverBadgeAction: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  modalCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.three,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
  },
  modalCloseButton: {
    padding: 4,
  },
  modalDescription: {
    fontSize: FontSize.sm,
    lineHeight: 20,
  },
  quickPresets: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  presetsLabel: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  presetChipText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  testStatusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  testStatusText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: '600',
    lineHeight: 18,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
