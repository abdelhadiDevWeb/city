import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { FontSize, Ink } from '@/constants/theme';
import { Icon } from '@/components/icon';
import { useAppState } from '@/context/app-state';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

export function NotificationBell() {
  const theme = useTheme();
  const { unreadCount } = useAppState();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unreadCount ? t('Notifications, {0} non lues', unreadCount) : t('Notifications')}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <Icon name="bell" size={20} color={theme.text} />
      {unreadCount > 0 && (
        <View style={[styles.badge, { borderColor: theme.background }]}>
          <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    minHeight: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: Ink,
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
});
