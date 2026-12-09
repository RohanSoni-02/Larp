import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View, type HostInstance, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Button } from '@/src/components/Button';
import { NavAction } from '@/src/components/Header';
import { useSession } from '@/src/features/auth/SessionProvider';
import { useMarkTourSeen, useMyProfile } from '@/src/features/profile/hooks';
import { useTourStore } from '@/src/stores/tour';
import { durations, easings, GUTTER, radius, springs, typography, useTheme } from '@/src/theme';

import { TOUR_STEPS } from './steps';
import { measureAnchor, type TourRect } from './TourAnchor';

/** Breathing room between a target and its spotlight. */
const PAD = 5;
/** Border that forms the scrim around the hole; wide enough to cover any screen from any target. */
const SCRIM_EDGE = 3000;
const CARD_GAP = 14;

/**
 * First-run tour. Dims the app, cuts a hole over one real control at a time
 * and switches to that tab behind the scrim, so people learn the actual
 * screen rather than a picture of it. Mounted once, over the tab navigator.
 */
export function AppTour() {
  const { colors, isDark, elevation } = useTheme();
  const reduceMotion = useReducedMotion();
  const userId = useSession().session?.user?.id;
  const { data: profile } = useMyProfile(userId);
  const { mutate: markTourSeen } = useMarkTourSeen();
  const { active, step, start, setStep, end } = useTourStore();

  const rootRef = useRef<HostInstance>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [rect, setRect] = useState<TourRect | null>(null);

  const opacity = useSharedValue(0);
  const placed = useRef(false);
  const closing = useRef(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);

  const tourDue = Boolean(userId && profile?.onboarded_at && !profile.toured_at);
  useEffect(() => {
    if (!userId || !tourDue || active) return;
    // Lets Home and the tab bar lay out before the first measurement.
    const timer = setTimeout(() => {
      markTourSeen(userId);
      start();
    }, 700);
    return () => clearTimeout(timer);
  }, [userId, tourDue, active, start, markTourSeen]);

  useEffect(() => {
    if (!active) return;
    placed.current = false;
    closing.current = false;
    opacity.set(reduceMotion ? 1 : withTiming(1, { duration: durations.enter, easing: easings.out }));
  }, [active, opacity, reduceMotion]);

  const current = TOUR_STEPS[step];

  useEffect(() => {
    if (!active || !current) return;
    if (current.route) router.navigate(current.route);
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void Promise.all([measureAnchor(current.target), measureRoot(rootRef.current)]).then(([target, root]) => {
        if (cancelled) return;
        if (!target) {
          setRect(null);
          return;
        }
        const next = {
          x: target.x - root.x - PAD,
          y: target.y - root.y - PAD,
          width: target.width + PAD * 2,
          height: target.height + PAD * 2,
        };
        setRect(next);
        const move = (value: typeof x, to: number) => {
          value.set(placed.current && !reduceMotion ? withSpring(to, springs.slide) : to);
        };
        move(x, next.x);
        move(y, next.y);
        move(w, next.width);
        move(h, next.height);
        placed.current = true;
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [active, current, reduceMotion, x, y, w, h]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    router.navigate('/');
    opacity.set(reduceMotion ? 0 : withTiming(0, { duration: durations.base, easing: easings.out }));
    setTimeout(end, reduceMotion ? 0 : durations.base);
  }, [end, opacity, reduceMotion]);

  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [active, close]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const holeStyle = useAnimatedStyle(() => ({
    left: x.value - SCRIM_EDGE,
    top: y.value - SCRIM_EDGE,
    width: w.value + SCRIM_EDGE * 2,
    height: h.value + SCRIM_EDGE * 2,
    borderRadius: Math.min(w.value, h.value) / 2 + SCRIM_EDGE,
  }));
  const ringStyle = useAnimatedStyle(() => ({
    left: x.value - 3,
    top: y.value - 3,
    width: w.value + 6,
    height: h.value + 6,
    borderRadius: Math.min(w.value, h.value) / 2 + 3,
  }));

  if (!active || !current) return null;

  const last = step === TOUR_STEPS.length - 1;
  const scrim = isDark ? 'rgba(0,0,0,0.74)' : 'rgba(14,15,28,0.62)';
  const placement: ViewStyle = !rect
    ? { top: size.height * 0.3 }
    : rect.y + rect.height / 2 > size.height / 2
      ? { bottom: size.height - rect.y + CARD_GAP }
      : { top: rect.y + rect.height + CARD_GAP };

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, rootStyle]}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
      accessibilityViewIsModal
      onStartShouldSetResponder={() => true}
    >
      <View ref={rootRef} collapsable={false} style={StyleSheet.absoluteFill} pointerEvents="none">
        {rect ? (
          <>
            <Animated.View style={[styles.hole, { borderColor: scrim }, holeStyle]} />
            <Animated.View style={[styles.ring, { borderColor: colors.accent }, ringStyle]} />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
        )}
      </View>

      <View style={[styles.cardWrap, placement]} pointerEvents="box-none">
        <Animated.View
          key={step}
          entering={FadeIn.duration(durations.base)}
          style={[styles.card, { backgroundColor: isDark ? colors.surface2 : colors.surface }, elevation.float]}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.cardTop}>
            <View
              style={styles.progress}
              accessibilityRole="progressbar"
              accessibilityLabel={`Step ${step + 1} of ${TOUR_STEPS.length}`}
            >
              {TOUR_STEPS.map((s, i) => (
                <View
                  key={s.target}
                  style={[styles.progressSeg, { backgroundColor: i <= step ? colors.accent : colors.surface3 }]}
                />
              ))}
            </View>
            {last ? null : <NavAction label="Skip tour" tone="muted" onPress={close} />}
          </View>

          <Text style={[typography.title1, { color: colors.ink }]} accessibilityRole="header">
            {current.title}
          </Text>
          <Text style={[typography.body, styles.body, { color: colors.muted }]}>{current.body}</Text>

          <View style={styles.actions}>
            {step > 0 ? (
              <Button title="Back" variant="secondary" size="sm" onPress={() => setStep(step - 1)} />
            ) : null}
            <View style={styles.spacer} />
            <Button title={last ? 'Finish' : 'Next'} size="sm" onPress={() => (last ? close() : setStep(step + 1))} />
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function measureRoot(node: HostInstance | null): Promise<{ x: number; y: number }> {
  if (!node) return Promise.resolve({ x: 0, y: 0 });
  return new Promise((resolve) => node.measureInWindow((x, y) => resolve({ x, y })));
}

const styles = StyleSheet.create({
  hole: { position: 'absolute', borderWidth: SCRIM_EDGE },
  ring: { position: 'absolute', borderWidth: 2 },
  cardWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: GUTTER },
  card: { width: '100%', maxWidth: 420, borderRadius: radius.xl, padding: 20, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8, minHeight: 24 },
  progress: { flex: 1, flexDirection: 'row', gap: 4 },
  progressSeg: { flex: 1, height: 4, borderRadius: 2 },
  body: { maxWidth: 360 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  spacer: { flex: 1 },
});
