import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/src/features/auth/SessionProvider';
import { officialMediaUrl } from '@/src/features/media/public';
import { useMyProfile } from '@/src/features/profile/hooks';
import { TourAnchor } from '@/src/features/tour/TourAnchor';
import { levelFromXp } from '@/src/gamification/levels';
import { fonts, useTheme } from '@/src/theme';

import { Avatar } from './Avatar';
import { TopBar } from './Header';
import { PressableScale } from './PressableScale';

/** Keep the profile in the same corner of all four primary screens. */
export function TabHeader({ right, home, ...props }: ComponentProps<typeof TopBar> & { home?: boolean }) {
  const { colors } = useTheme();
  const { session } = useSession();
  const { data: profile } = useMyProfile(session?.user.id);
  const level = profile ? levelFromXp(profile.xp_total).level : null;

  return (
    <TopBar
      {...props}
      right={
        <>
          {right}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={level ? `Your profile, level ${level}` : 'Your profile'}
            onPress={() => router.navigate('/(tabs)/profile')}
            style={styles.profile}
          >
            {/* Only Home owns this anchor: inactive tabs can stay mounted. */}
            {home ? <TourAnchor id="profile-avatar" /> : null}
            <Avatar
              name={profile?.display_name ?? 'You'}
              color={profile?.avatar_color}
              uri={officialMediaUrl(profile?.avatar_path)}
              size={34}
              shape="circle"
            />
            {level ? (
              <View style={[styles.badge, { backgroundColor: colors.ink, borderColor: colors.bg }]}>
                <Text style={[styles.level, { color: colors.bg }]} maxFontSizeMultiplier={1.1}>
                  LV {level}
                </Text>
              </View>
            ) : null}
          </PressableScale>
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  profile: { width: 44, height: 48, marginLeft: 6, paddingTop: 3, alignItems: 'center' },
  badge: { position: 'absolute', bottom: 1, borderRadius: 9, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 2 },
  level: { fontFamily: fonts.num, fontSize: 11, lineHeight: 12, fontVariant: ['tabular-nums'] },
});
