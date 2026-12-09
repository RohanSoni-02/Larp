import { BricolageGrotesque_400Regular } from '@expo-google-fonts/bricolage-grotesque/400Regular';
import { BricolageGrotesque_500Medium } from '@expo-google-fonts/bricolage-grotesque/500Medium';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold';
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { useFonts } from 'expo-font';
import type { TextStyle } from 'react-native';

/**
 * One family, three optical cuts of Bricolage Grotesque: the text cut for UI
 * and copy, the 96pt display cut for heavy titles, and a condensed cut for
 * numbers. The display cut is spaced tightly by design, so titles set in it
 * need little or no negative letterSpacing.
 */
export const fonts = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesqueDisplay_800ExtraBold',
  /** The logotype keeps the text cut so the mark never shifts. */
  wordmark: 'BricolageGrotesque_800ExtraBold',
  body: 'BricolageGrotesque_400Regular',
  bodyMedium: 'BricolageGrotesque_500Medium',
  bodyBold: 'BricolageGrotesque_600SemiBold',
  bold: 'BricolageGrotesque_700Bold',
  /** Condensed numerals for stats, timers, ranks and XP. */
  num: 'BricolageGrotesqueCondensed_700Bold',
  numHeavy: 'BricolageGrotesqueCondensed_800ExtraBold',
  numMedium: 'BricolageGrotesqueCondensed_600SemiBold',
} as const;

const tabular: TextStyle['fontVariant'] = ['tabular-nums'];

export const typography = {
  largeTitle: { fontFamily: fonts.displayHeavy, fontSize: 34, lineHeight: 38, letterSpacing: -0.25 },
  title1: { fontFamily: fonts.displayHeavy, fontSize: 26, lineHeight: 30, letterSpacing: 0 },
  title2: { fontFamily: fonts.display, fontSize: 21, lineHeight: 25, letterSpacing: -0.55 },
  title3: { fontFamily: fonts.display, fontSize: 17, lineHeight: 22, letterSpacing: -0.3 },
  headline: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20, letterSpacing: -0.15 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, letterSpacing: -0.1 },
  callout: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, letterSpacing: -0.05 },
  subhead: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  footnote: { fontFamily: fonts.body, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 15 },
  micro: { fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 13, letterSpacing: 0.1 },
  stat: { fontFamily: fonts.num, fontSize: 24, lineHeight: 27, letterSpacing: 0, fontVariant: tabular },
  statLarge: { fontFamily: fonts.numHeavy, fontSize: 40, lineHeight: 42, letterSpacing: 0, fontVariant: tabular },
  statLabel: { fontFamily: fonts.bodyMedium, fontSize: 11.5, lineHeight: 14 },
} satisfies Record<string, TextStyle>;

/** Every family named in `fonts` must be loaded here. */
export function useAppFonts(): [boolean, Error | null] {
  const [loaded, error] = useFonts({
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    BricolageGrotesqueDisplay_800ExtraBold: require('@/assets/fonts/BricolageGrotesqueDisplay-ExtraBold.ttf'),
    BricolageGrotesqueCondensed_600SemiBold: require('@/assets/fonts/BricolageGrotesqueCondensed-SemiBold.ttf'),
    BricolageGrotesqueCondensed_700Bold: require('@/assets/fonts/BricolageGrotesqueCondensed-Bold.ttf'),
    BricolageGrotesqueCondensed_800ExtraBold: require('@/assets/fonts/BricolageGrotesqueCondensed-ExtraBold.ttf'),
  });
  return [loaded, error];
}
