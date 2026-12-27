import { useEffect, useState } from 'react';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, LogBox, useColorScheme, View } from 'react-native';

import { Text } from '@/components/text';
import { SplashOverlay } from '@/components/splash-overlay';
import { InAppNotificationBanner } from '@/components/in-app-banner';
import { Brand, FontSize } from '@/constants/theme';
import { AppStateProvider, useAppState } from '@/context/app-state';
import { loadLangue, t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';

LogBox.ignoreLogs([
  '[expo-notifications] Push notifications (remote notifications) are unavailable in Expo Go',
  '`expo-notifications` functionality is not fully supported in Expo Go',
  '[PushNotifications] setNotificationChannelAsync skipped',
  '[PushNotifications] Could not retrieve Expo push token',
]);

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { authStatus } = useAppState();
  const signedIn = authStatus === "signedIn";
  const theme = useTheme();
  const router = useRouter();

  // Open notifications screen when the user taps a system push notification
  useEffect(() => {
    try {
      const sub = Notifications.addNotificationResponseReceivedListener?.((response) => {
        const route = response?.notification?.request?.content?.data?.route;
        if (route && typeof route === 'string') {
          router.push(route as any);
        } else {
          router.push('/notifications');
        }
      });

      return () => {
        sub?.remove?.();
      };
    } catch (e) {
      console.warn('[PushNotifications] addNotificationResponseReceivedListener skipped:', e);
    }
  }, [router]);

  // Keep the splash screen until the saved session has been checked, so a signed-in
  // resident never sees the login screen flash.
  useEffect(() => {
    if (authStatus !== "loading") SplashScreen.hideAsync().catch(() => {});
  }, [authStatus]);

  if (authStatus === "loading") return null;
  if (authStatus === "unreachable") {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32, backgroundColor: theme.background }}>
        <ActivityIndicator color={Brand} />
        <Text reading accessibilityLiveRegion="polite" style={{ textAlign: 'center', color: theme.textSecondary }}>
          {t('Connexion au serveur en cours… Vérifiez votre réseau, vous restez connecté.')}
        </Text>
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
        headerStyle: { backgroundColor: theme.background },
        headerShadowVisible: false,
        headerTintColor: theme.text,
        headerTitleStyle: { fontSize: FontSize.lg, fontWeight: '700' },
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: t('Notifications') }} />
        <Stack.Screen name="edit-profile" options={{ headerShown: true, title: t('Modifier le profil'), presentation: "modal" }} />
        <Stack.Screen name="signalements" options={{ headerShown: true, title: t('Mes signalements') }} />
        <Stack.Screen name="comptes" options={{ headerShown: true, title: t('Où va mon argent ?') }} />
        <Stack.Screen name="signaler" options={{ headerShown: true, title: t('Signaler un problème'), presentation: "modal" }} />
      </Stack.Protected>
      <Stack.Protected guard={authStatus === "mustChangePassword"}>
        <Stack.Screen name="change-password" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Protected guard={authStatus === "signedOut"}>
        <Stack.Screen name="login" options={{ animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const theme = useTheme();
  const [ready, setReady] = useState(false);
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  // The language decides every text and the reading direction: nothing is drawn before it.
  useEffect(() => {
    void loadLangue().then(setReady);
  }, []);
  if (!ready) return null;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: { ...base.colors, primary: Brand, background: theme.background, card: theme.card, text: theme.text, border: theme.border },
      }}>
      <AppStateProvider>
        <StatusBar style="auto" />
        <RootNavigator />
        <InAppNotificationBanner />
      </AppStateProvider>
      <SplashOverlay />
    </ThemeProvider>
  );
}
