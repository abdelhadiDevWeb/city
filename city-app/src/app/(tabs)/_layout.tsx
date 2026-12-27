import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { FontSize } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { isArabic, t } from '@/i18n';

function tabIcon(name: IconName) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <Icon name={name} size={24} color={color} />;
  };
}

export default function TabsLayout() {
  const theme = useTheme();
  const { paiements } = useAppState();
  const insets = useSafeAreaInsets();
  const toSettle = paiements.filter((p) => p.statut !== 'paye').length;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.brandText,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarHideOnKeyboard: true,
        // The bar has a fixed height: its labels do not follow very large text settings.
        tabBarAllowFontScaling: false,
        // Tall enough for the letters that go below the line.
        tabBarStyle: { height: 60 + insets.bottom, backgroundColor: theme.card, borderTopColor: theme.border },
        tabBarLabelStyle: { fontSize: FontSize.xs, lineHeight: isArabic() ? 18 : 16, fontWeight: '700' },
        tabBarBadgeStyle: { backgroundColor: theme.brand, color: theme.onBrand, fontSize: FontSize.xs, fontWeight: '800' },
      }}>
      <Tabs.Screen name="index" options={{ title: t('Accueil'), tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="chat" options={{ title: t('Discussion'), tabBarIcon: tabIcon('chat') }} />
      <Tabs.Screen name="payments" options={{ title: t('Paiements'), tabBarIcon: tabIcon('payments'), tabBarBadge: toSettle || undefined }} />
      <Tabs.Screen name="profile" options={{ title: t('Profil'), tabBarIcon: tabIcon('profile') }} />
    </Tabs>
  );
}
