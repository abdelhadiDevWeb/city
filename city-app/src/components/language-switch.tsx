import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui';
import { changeLangue, isArabic } from '@/i18n';

// Each language is written in its own script, so it can be found from the other one.
export function LanguageSwitch() {
  return (
    <View style={styles.row}>
      <Chip label="Français" active={!isArabic()} onPress={() => void changeLangue('fr')} />
      <Chip label="العربية" active={isArabic()} onPress={() => void changeLangue('ar')} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
