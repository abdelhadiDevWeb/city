import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { Text } from '@/components/text';
import { Icon, type IconName } from '@/components/icon';
import { Control, FontSize, MaxReadingScale, Radius, Spacing, TouchSlop } from '@/constants/theme';
import { isArabic, t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>{children}</View>;
}

type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  loading = false,
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** `md` for a small button inside a card. */
  size?: keyof typeof Control;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary },
    brand: { bg: theme.brand, fg: theme.onBrand, border: theme.brand },
    secondary: { bg: theme.card, fg: theme.text, border: theme.border },
    danger: { bg: theme.dangerSoft, fg: theme.danger, border: theme.dangerSoft },
  };
  const inactive = disabled || loading;
  const { bg, fg, border } = disabled && !loading ? { bg: theme.backgroundSelected, fg: theme.textMuted, border: theme.backgroundSelected } : palette[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      hitSlop={size === 'md' ? TouchSlop : undefined}
      style={({ pressed }) => [
        styles.button,
        size === 'md' && styles.buttonSmall,
        { backgroundColor: bg, borderColor: border, opacity: loading ? 0.6 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={18} color={fg} />}
      <Text style={[styles.buttonLabel, size === 'md' && styles.buttonLabelSmall, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** An icon alone, on a surface big enough for a finger. */
export function IconButton({ icon, label, onPress, color, disabled, size = 20, style }: { icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean; size?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} hitSlop={TouchSlop} style={({ pressed }) => [styles.iconButton, style, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={size} color={color ?? theme.textMuted} />
    </Pressable>
  );
}

export function TextField({
  label,
  icon,
  error,
  secure = false,
  ...inputProps
}: { label: string; icon?: IconName; error?: string; secure?: boolean } & TextInputProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secure);
  const locked = inputProps.editable === false;
  const borderColor = error ? theme.danger : focused ? theme.brand : theme.border;

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{label}</Text>
      <View style={[styles.inputRow, { backgroundColor: locked ? theme.backgroundElement : theme.card, borderColor }, focused && { boxShadow: `0 0 0 4px ${theme.brand}22` }]}>
        {icon && <Icon name={icon} size={20} color={focused ? theme.brandText : theme.textMuted} />}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error}
          maxFontSizeMultiplier={MaxReadingScale}
          placeholderTextColor={theme.textMuted}
          secureTextEntry={hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // Emails, phone numbers and passwords are written left to right, on the reading side.
          style={[styles.input, { color: locked ? theme.textSecondary : theme.text }, isArabic() && { textAlign: 'right', writingDirection: secure || inputProps.keyboardType ? 'ltr' : 'rtl' }]}
          {...inputProps}
        />
        {secure && (
          <IconButton
            icon={hidden ? 'eye' : 'eyeOff'}
            label={hidden ? t('Afficher le mot de passe') : t('Masquer le mot de passe')}
            onPress={() => setHidden((h) => !h)}
            style={styles.fieldAction}
          />
        )}
        {locked && <Icon name="lock" size={16} color={theme.textMuted} />}
      </View>
      {error && <Text reading style={[styles.fieldError, { color: theme.danger }]}>{error}</Text>}
    </View>
  );
}

export type PillTone = 'success' | 'warning' | 'danger' | 'brand' | 'neutral';

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: PillTone; icon?: IconName }) {
  const theme = useTheme();
  const tones: Record<PillTone, { bg: string; fg: string }> = {
    success: { bg: theme.successSoft, fg: theme.success },
    warning: { bg: theme.warningSoft, fg: theme.warning },
    danger: { bg: theme.dangerSoft, fg: theme.danger },
    brand: { bg: theme.brandSoft, fg: theme.brandText },
    neutral: { bg: theme.backgroundElement, fg: theme.textSecondary },
  };
  const { bg, fg } = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon && <Icon name={icon} size={12} color={fg} />}
      <Text style={[styles.pillLabel, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Chip({ label, active, onPress, count }: { label: string; active: boolean; onPress: () => void; count?: number }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      hitSlop={{ top: TouchSlop, bottom: TouchSlop }}
      style={[styles.chip, active ? { backgroundColor: theme.primary, borderColor: theme.primary } : { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.chipLabel, { color: active ? theme.onPrimary : theme.textSecondary }]}>
        {label}
        {count !== undefined && <Text style={{ color: active ? theme.onPrimary : theme.textMuted }}> {count}</Text>}
      </Text>
    </Pressable>
  );
}

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.sectionTitle}>
      {/* Arabic has no capitals: at the same size it would look smaller. */}
      <Text style={[styles.sectionTitleText, { color: theme.textSecondary }, isArabic() && { fontSize: FontSize.sm }]}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    boxShadow: '0 1px 2px rgba(28, 25, 23, 0.05)',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: Control.lg,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  buttonSmall: {
    minHeight: Control.md,
    paddingHorizontal: Spacing.three,
  },
  buttonLabel: {
    fontSize: FontSize.md,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  buttonLabelSmall: {
    fontSize: FontSize.sm,
  },
  iconButton: {
    width: Control.md,
    height: Control.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.full,
  },
  fieldAction: {
    marginEnd: -10,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: Control.lg,
    paddingHorizontal: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.md,
    paddingVertical: 12,
    outlineStyle: 'none',
  } as object,
  fieldError: {
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  pillLabel: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  chip: {
    minHeight: Control.md,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  chipLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.two,
    marginTop: Spacing.two,
  },
  sectionTitleText: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
});
