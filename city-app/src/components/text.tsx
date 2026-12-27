import { Platform, Text as NativeText, TextInput as NativeTextInput, type TextInputProps, type TextProps } from 'react-native';

import { MaxFontScale, MaxReadingScale } from '@/constants/theme';
import { isArabic } from '@/i18n';

/** `reading`: a text to read, which may grow to twice its size. */
export function Text({ style, reading = false, ...props }: TextProps & { reading?: boolean }) {
  const max = reading ? MaxReadingScale : MaxFontScale;
  if (!isArabic()) return <NativeText maxFontSizeMultiplier={max} style={style} {...props} />;
  // Arabic letters are joined: any letter spacing cuts the words, so it is removed.
  return <NativeText maxFontSizeMultiplier={max} style={[Platform.OS === 'web' && { textAlign: 'right' }, style, { letterSpacing: 0 }]} {...props} />;
}

/** A free text field: written from the right in Arabic. */
export function TextInput({ style, ...props }: TextInputProps) {
  return <NativeTextInput maxFontSizeMultiplier={MaxReadingScale} style={isArabic() ? [style, { textAlign: 'right', writingDirection: 'rtl' }] : style} {...props} />;
}
