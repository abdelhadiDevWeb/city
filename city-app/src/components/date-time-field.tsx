import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Chip } from '@/components/ui';
import { FontSize } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isArabic, t } from '@/i18n';

const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const JOURS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAYS_AHEAD = 60;
const HOURS = Array.from({ length: 31 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

const two = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;

function dayName(d: Date, index: number): string {
  if (index === 0) return t('Aujourd’hui');
  if (index === 1) return t('Demain');
  return `${(isArabic() ? JOURS_AR : JOURS)[d.getDay()]} ${two(d.getDate())}/${two(d.getMonth() + 1)}`;
}

/** Day then hour, picked with a tap. The value ("30/12/2026 · 16:00") reads the same in both languages. */
export function DateTimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const theme = useTheme();
  const [days] = useState(() => {
    const today = new Date();
    return Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i));
  });
  const [day = '', hour = ''] = value.split(' · ');

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
        {days.map((d, i) => {
          const id = key(d);
          return <Chip key={id} label={dayName(d, i)} active={day === id} onPress={() => onChange(day === id ? '' : [id, hour].filter(Boolean).join(' · '))} />;
        })}
      </ScrollView>
      {!!day && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
          {HOURS.map((h) => (
            <Chip key={h} label={h} active={hour === h} onPress={() => onChange(hour === h ? day : `${day} · ${h}`)} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontSize: FontSize.sm, fontWeight: '600' },
  row: { gap: 8 },
});
