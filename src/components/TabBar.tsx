import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/src/components/Icon';
import { PressableScale } from '@/src/components/PressableScale';
import type { TourTargetId } from '@/src/features/tour/steps';
import { TourAnchor } from '@/src/features/tour/TourAnchor';
import { formatClock } from '@/src/lib/format';
import { useNow } from '@/src/lib/useNow';
import { elapsedSec, useSessionStore } from '@/src/stores/session';
import { fonts, GUTTER, useTheme } from '@/src/theme';
import { springs } from '@/src/theme/motion';

const BAR_HEIGHT = 64;
const LIFT = 12;
const PLAY_SIZE = 60;

/** Only the live button needs to redraw as seconds tick by. */
function SessionClock() {
  const { colors } = useTheme();
  const active = useSessionStore((s) => s.active);
  const now = useNow();
  return (
    <>
      <Icon name={active?.runningSince ? 'timer' : 'pause'} size={18} color={colors.accentInk} />
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.1}
        style={[styles.clock, { color: colors.accentInk }]}
      >
        {formatClock(elapsedSec(active, now))}
      </Text>
    </>
  );
}

/** The icon dips and springs back when its tab becomes active. */
function TabIcon({ focused, children }: { focused: boolean; children: ReactNode }) {
  const scale = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  const wasFocused = useRef(focused);

  useEffect(() => {
    const changed = wasFocused.current !== focused;
    wasFocused.current = focused;
    if (!changed || !focused || reduceMotion) return;
    scale.value = withSequence(withTiming(0.86, { duration: 70 }), withSpring(1, springs.reward));
  }, [focused, reduceMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
}

/**
 * The centre button launches a session and never becomes a selected tab.
 * Profile stays mounted as a route, accessible from the header avatar.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, isDark, elevation } = useTheme();
  const { width } = useWindowDimensions();
  // Keep four 48pt tabs and 8pt gaps even on a 320pt phone.
  const gutter = width < 360 ? 8 : GUTTER;
  const sessionState = useSessionStore((s) => (!s.active ? null : s.active.runningSince ? 'running' : 'paused'));

  const press = (routeKey: string, focused: boolean) => {
    const event = emitter.emit({ type: 'tabPress', target: routeKey, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(routeKey);
  };

  const activeKey = state.routes[state.index]?.key;

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: colors.bg,
          paddingBottom: Math.max(insets.bottom, 10),
          paddingHorizontal: Math.max(gutter, insets.left || 0, insets.right || 0),
        },
      ]}
    >
      <View style={styles.dock}>
        <View
          pointerEvents="none"
          style={[styles.rail, { backgroundColor: isDark ? colors.surface : colors.surface2 }]}
        />
        {state.routes.map((route) => {
          if (route.name === 'profile') return null;
          if (route.name === 'start') {
            return (
              <View key={route.key} style={[styles.socket, { backgroundColor: colors.bg }]}>
                <PressableScale
                  onPress={() => press(route.key, false)}
                  scale={0.93}
                  accessibilityRole="button"
                  accessibilityLabel={
                    sessionState ? `Return to ${sessionState} practice session` : 'Start a practice session'
                  }
                  style={[
                    styles.start,
                    { backgroundColor: colors.accent },
                    !isDark && [styles.startLift, { shadowColor: colors.accent }],
                  ]}
                >
                  <TourAnchor id="start" />
                  {sessionState ? (
                    <SessionClock />
                  ) : (
                    <View style={{ paddingLeft: 3 }}>
                      <Icon name="play" size={25} color={colors.accentInk} />
                    </View>
                  )}
                </PressableScale>
              </View>
            );
          }
          const focused = route.key === activeKey;
          const { options } = descriptors[route.key]!;
          const label = typeof options.title === 'string' ? options.title : route.name;
          const tint = focused ? colors.accentStrong : colors.muted;
          return (
            <PressableScale
              key={route.key}
              onPress={() => press(route.key, focused)}
              scale={0.92}
              pressedOpacity={0.6}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={[
                styles.item,
                focused && { backgroundColor: isDark ? colors.surface3 : colors.surface },
                focused && elevation.card,
              ]}
            >
              <TourAnchor id={`tab:${route.name}` as TourTargetId} />
              <TabIcon focused={focused}>{options.tabBarIcon?.({ focused, color: tint, size: 22 })}</TabIcon>
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                adjustsFontSizeToFit
                style={[styles.label, { color: tint, fontFamily: focused ? fonts.bodyBold : fonts.bodyMedium }]}
              >
                {label}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 2 },
  dock: {
    width: '100%',
    maxWidth: 520,
    height: BAR_HEIGHT + LIFT,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 5,
    gap: 8,
  },
  rail: { ...StyleSheet.absoluteFill, top: LIFT, borderRadius: BAR_HEIGHT / 2 },
  item: {
    flex: 1,
    minWidth: 0,
    height: BAR_HEIGHT - 10,
    marginBottom: 5,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: { fontSize: 12, lineHeight: 15, letterSpacing: -0.1 },
  socket: { alignSelf: 'flex-start', padding: 5, borderRadius: 35 },
  start: {
    width: PLAY_SIZE,
    height: PLAY_SIZE,
    borderRadius: PLAY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clock: { fontFamily: fonts.num, fontSize: 14, fontVariant: ['tabular-nums'] },
  startLift: { shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
});
