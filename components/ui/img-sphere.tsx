import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  Keyframe,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { Button } from '@/src/components/Button';
import { Icon } from '@/src/components/Icon';
import { fonts, useTheme } from '@/src/theme';
import { durations, easings, springs } from '@/src/theme/motion';

export interface ImageData {
  id: string;
  src: string;
  alt: string;
  title?: string;
  description?: string;
  skillId?: string;
  badge?: string;
  color?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface SphereImageGridProps {
  images?: ImageData[];
  containerSize?: number;
  sphereRadius?: number;
  /** Degrees of rotation per pixel dragged. */
  dragSensitivity?: number;
  /** Share of fling speed kept each frame after release. */
  momentumDecay?: number;
  /** Fling speed cap, in degrees per frame. */
  maxRotationSpeed?: number;
  /** Diameter of the nearest orb as a share of `containerSize`. */
  baseImageScale?: number;
  autoRotate?: boolean;
  /** Degrees per frame. */
  autoRotateSpeed?: number;
  selectedSkillId?: string | null;
  showLabels?: boolean;
  /** The surface behind the sphere. Orbs are cut out of it and labels are haloed in it. */
  backdropColor?: string;
}

const DEG = Math.PI / 180;
/** Eye distance from the centre in sphere radii; smaller means stronger perspective. */
const EYE = 5;
/** Perspective factor of a node dead ahead. Orbs render at this size and only ever scale down. */
const NEAREST = EYE / (EYE - 1);
/** Labels fade in once a node faces the viewer past this depth (1 = straight ahead)… */
const LABEL_DEPTH = 0.12;
/** …and are fully opaque this much further round. */
const LABEL_FADE = 0.3;
const LABEL_GAP = 3;
const LABEL_HEIGHT = 15;
const LABEL_PAD = 4;
/** Time constants for label fades; exits are quicker so a label handing off to a nearer copy never lingers. */
const LABEL_IN_MS = 110;
const LABEL_OUT_MS = 45;

type Frame = {
  /** Centre, in container coordinates. */
  x: number;
  y: number;
  /** Depth: 1 faces the viewer, -1 is directly behind. */
  d: number;
  /** Size relative to the nearest orb. */
  s: number;
  /** Label opacity, eased toward `t` every frame. */
  l: number;
  t: number;
};

type Scene = {
  points: number[][];
  /** Nodes showing the same skill share a group, so it is labelled once. */
  groups: number[];
  labelled: boolean[];
  /** Higher wins label space first. */
  priority: number[];
  size: number;
  radius: number;
  orb: number;
  showLabels: boolean;
};

/** Even spread of `n` points over the unit sphere (Fibonacci lattice). */
function fibonacciSphere(n: number): number[][] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const points: number[][] = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - y * y);
    points.push([Math.cos(golden * i) * r, y, Math.sin(golden * i) * r]);
  }
  return points;
}

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

/** The far side of the sphere fades out completely, so only the near half reads. */
function depthOpacity(d: number): number {
  'worklet';
  return clamp((d + 0.45) / 0.55, 0, 1);
}

/**
 * Projects every node for the current rotation, then hands out label space
 * nearest-first: a label shows only if its node faces the viewer, its skill
 * isn't labelled yet, and it would not overlap another label or any visible orb.
 */
function layoutFrames(
  scene: Scene,
  rx: number,
  ry: number,
  widths: number[],
  hovered: number,
  prev: Frame[],
  dt: number,
): Frame[] {
  'worklet';
  const { points, size, radius, orb } = scene;
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const centre = size / 2;

  const frames: Frame[] = [];
  for (let i = 0; i < points.length; i++) {
    const [px, py, pz] = points[i]!;
    const x1 = px! * cosY + pz! * sinY;
    const z1 = pz! * cosY - px! * sinY;
    const y2 = py! * cosX - z1 * sinX;
    const d = py! * sinX + z1 * cosX;
    const p = EYE / (EYE - d);
    frames.push({
      x: centre + x1 * radius * p,
      y: centre + y2 * radius * p,
      d,
      s: (p / NEAREST) * (0.7 + 0.15 * (d + 1)),
      l: 0,
      t: 0,
    });
  }

  if (!scene.showLabels) return frames;

  const rank = (i: number) => (i === hovered ? 4 : 0) + scene.priority[i]!;
  const showing = (i: number) => (prev[i]?.l ?? 0) > 0.15;
  // Labels already on screen keep their place while they're still strong, so a skill's
  // label doesn't hop to a nearer copy at every chance, nor cling to one turning away.
  const holding = (i: number) => showing(i) && frames[i]!.d > LABEL_DEPTH + LABEL_FADE / 2;
  const order: number[] = [];
  for (let i = 0; i < frames.length; i++) order.push(i);
  order.sort((a, b) => rank(b) - rank(a) || Number(holding(b)) - Number(holding(a)) || frames[b]!.d - frames[a]!.d);

  const hits = (list: number[], x0: number, y0: number, x1: number, y1: number) => {
    for (let b = 0; b < list.length; b += 4) {
      if (x0 < list[b + 2]! && x1 > list[b]! && y0 < list[b + 3]! && y1 > list[b + 1]!) return true;
    }
    return false;
  };

  const fadeIn = 1 - Math.exp(-dt / LABEL_IN_MS);
  const fadeOut = 1 - Math.exp(-dt / LABEL_OUT_MS);
  const claimed: number[] = [];
  const boxes: number[] = [];
  /** Labels on their way out still own their space, so nothing new lands on top of them. */
  const leaving: number[] = [];
  for (const i of order) {
    const f = frames[i]!;
    const w = widths[i] ?? 0;
    const was = prev[i]?.l ?? 0;
    if (scene.labelled[i] && w > 0) {
      // A selected or hovered skill keeps a full-strength label anywhere on the near half.
      const fade = rank(i) > 0 ? (f.d > 0 ? 1 : 0) : (f.d - LABEL_DEPTH) / LABEL_FADE;
      // Showing labels get a few pixels of slack so an orb edge grazing them doesn't make them flicker.
      const slack = was > 0.5 ? 6 : 1;
      const y0 = f.y + (orb * f.s) / 2 + LABEL_GAP;
      const y1 = y0 + LABEL_HEIGHT;
      const x0 = f.x - w / 2 - LABEL_PAD;
      const x1 = f.x + w / 2 + LABEL_PAD;
      let clear =
        fade > 0 &&
        claimed.indexOf(scene.groups[i]!) === -1 &&
        x0 >= 0 &&
        x1 <= size &&
        y1 <= size &&
        !hits(boxes, x0, y0, x1, y1) &&
        (showing(i) || rank(i) > 0 || !hits(leaving, x0, y0, x1, y1));
      for (let j = 0; clear && j < frames.length; j++) {
        const o = frames[j]!;
        if (j === i || depthOpacity(o.d) < 0.15) continue;
        const r = (orb * o.s) / 2 - slack;
        const nx = clamp(o.x, x0, x1) - o.x;
        const ny = clamp(o.y, y0, y1) - o.y;
        if (nx * nx + ny * ny < r * r) clear = false;
      }
      if (clear) {
        claimed.push(scene.groups[i]!);
        boxes.push(x0, y0, x1, y1);
        f.t = Math.min(1, fade);
      } else if (showing(i)) {
        leaving.push(x0, y0, x1, y1);
      }
    }
    f.l = was + (f.t - was) * (f.t > was ? fadeIn : fadeOut);
  }
  return frames;
}

const spotlightIn = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.96 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: easings.out },
}).duration(durations.base);

function SphereNode({
  image,
  index,
  frames,
  orb,
  primary,
  selected,
  dimmed,
  backdrop,
  reduceMotion,
  onPress,
  onPressIn,
  onHover,
}: {
  image: ImageData;
  index: number;
  frames: SharedValue<Frame[]>;
  orb: number;
  /** First node of its skill: the one screen readers see. */
  primary: boolean;
  selected: boolean;
  dimmed: boolean;
  backdrop: string;
  reduceMotion: boolean;
  onPress: (index: number) => void;
  onPressIn: () => void;
  onHover: (index: number) => void;
}) {
  const { colors } = useTheme();
  const pressed = useSharedValue(0);
  const hover = useSharedValue(0);

  const style = useAnimatedStyle(() => {
    const f = frames.get()[index];
    if (!f) return { opacity: 0 };
    const press = pressed.get();
    return {
      opacity: depthOpacity(f.d) * (dimmed ? 0.35 : 1) * (reduceMotion ? 1 - 0.3 * press : 1),
      zIndex: Math.round((f.d + 1) * 10),
      transform: [
        { translateX: f.x - orb / 2 },
        { translateY: f.y - orb / 2 },
        { scale: f.s * (reduceMotion ? 1 : (1 - 0.08 * press) * (1 + 0.08 * hover.get())) },
      ],
    };
  });

  return (
    <Animated.View style={[styles.node, { width: orb, height: orb }, style]}>
      <Pressable
        onPress={() => onPress(index)}
        onPressIn={() => {
          pressed.set(withSpring(1, springs.press));
          onPressIn();
        }}
        onPressOut={() => pressed.set(withSpring(0, springs.press))}
        onHoverIn={() => {
          hover.set(withSpring(1, springs.press));
          onHover(index);
        }}
        onHoverOut={() => {
          hover.set(withSpring(0, springs.press));
          onHover(-1);
        }}
        accessibilityRole="button"
        accessibilityLabel={image.title ?? image.alt}
        accessibilityState={{ selected }}
        accessibilityElementsHidden={!primary}
        importantForAccessibility={primary ? 'auto' : 'no-hide-descendants'}
        style={styles.fill}
      >
        <View style={[styles.orb, { backgroundColor: colors.surface3, borderColor: backdrop }]}>
          <Image source={{ uri: image.src }} style={styles.fill} resizeMode="cover" />
        </View>
        {selected ? <View pointerEvents="none" style={[styles.ring, { borderColor: colors.ink }]} /> : null}
      </Pressable>
    </Animated.View>
  );
}

function SphereLabel({
  title,
  index,
  frames,
  widths,
  orb,
  halo,
  selected,
  dimmed,
  onMeasure,
}: {
  title: string;
  index: number;
  frames: SharedValue<Frame[]>;
  widths: SharedValue<number[]>;
  orb: number;
  halo: string;
  selected: boolean;
  dimmed: boolean;
  onMeasure: (index: number, width: number) => void;
}) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => {
    const f = frames.get()[index];
    const w = widths.get()[index] ?? 0;
    if (!f || w === 0) return { opacity: 0 };
    return {
      opacity: f.l * (dimmed ? 0.55 : 1),
      transform: [{ translateX: f.x - w / 2 }, { translateY: f.y + (orb * f.s) / 2 + LABEL_GAP }],
    };
  });

  return (
    <Animated.Text
      numberOfLines={1}
      onLayout={(e) => onMeasure(index, e.nativeEvent.layout.width)}
      style={[styles.label, selected && styles.labelSelected, { color: colors.ink, textShadowColor: halo }, style]}
    >
      {title}
    </Animated.Text>
  );
}

function Spotlight({ image: open, onClose }: { image: ImageData | null; onClose: () => void }) {
  const { colors, elevation, isDark } = useTheme();
  // Keep the last card rendered so it fades out with the modal instead of vanishing first.
  const [image, setImage] = useState(open);
  if (open !== null && open !== image) setImage(open);

  return (
    <Modal visible={open !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        {image ? (
          <Animated.View
            entering={spotlightIn}
            style={[
              styles.sheet,
              { backgroundColor: colors.surface, borderColor: isDark ? colors.line : 'transparent' },
              elevation.float,
            ]}
          >
            <View style={[styles.sheetPhoto, { backgroundColor: colors.surface3 }]}>
              <Image source={{ uri: image.src }} accessibilityLabel={image.alt} style={styles.fill} resizeMode="cover" />
              {image.badge ? (
                <View style={styles.badge}>
                  {image.color ? <View style={[styles.badgeDot, { backgroundColor: image.color }]} /> : null}
                  <Text style={styles.badgeText}>{image.badge}</Text>
                </View>
              ) : null}
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.close}
              >
                <Icon name="close" size={13} color="#FFFFFF" weight="bold" />
              </Pressable>
            </View>
            <View style={styles.sheetBody}>
              {image.title ? <Text style={[styles.sheetTitle, { color: colors.ink }]}>{image.title}</Text> : null}
              {image.description ? (
                <Text style={[styles.sheetText, { color: colors.muted }]}>{image.description}</Text>
              ) : null}
              {image.onAction && image.actionLabel ? (
                <Button
                  title={image.actionLabel}
                  onPress={() => {
                    const action = image.onAction;
                    onClose();
                    action?.();
                  }}
                  style={styles.sheetAction}
                />
              ) : null}
            </View>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

/**
 * A spinnable sphere of skill photos. Drag to turn it, tap an orb for details.
 * Rotation, momentum and label placement all run on the UI thread; React only
 * renders when the images, the selection or the spotlight change.
 */
export default function SphereImageGrid({
  images = [],
  containerSize = 340,
  sphereRadius,
  dragSensitivity = 0.5,
  momentumDecay = 0.95,
  maxRotationSpeed = 5,
  baseImageScale = 0.19,
  autoRotate = false,
  autoRotateSpeed = 0.3,
  selectedSkillId = null,
  showLabels = false,
  backdropColor,
}: SphereImageGridProps) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [spotlight, setSpotlight] = useState<ImageData | null>(null);
  const [grabbing, setGrabbing] = useState(false);

  const radius = sphereRadius ?? containerSize * 0.4;
  const orb = containerSize * baseImageScale;
  const backdrop = backdropColor ?? colors.surface2;

  const isSelected = useCallback(
    (image: ImageData) => Boolean(selectedSkillId && (image.skillId === selectedSkillId || image.id === selectedSkillId)),
    [selectedSkillId],
  );

  const scene = useMemo((): Scene => {
    const keys = new Map<string, number>();
    const groups = images.map((image) => {
      const key = image.skillId ?? image.title ?? image.id;
      if (!keys.has(key)) keys.set(key, keys.size);
      return keys.get(key)!;
    });
    return {
      points: fibonacciSphere(images.length),
      groups,
      labelled: images.map((image) => Boolean(image.title)),
      priority: images.map((image) => (isSelected(image) ? 2 : 0)),
      size: containerSize,
      radius,
      orb,
      showLabels,
    };
  }, [images, isSelected, containerSize, radius, orb, showLabels]);

  const primary = useMemo(() => scene.groups.map((g, i) => scene.groups.indexOf(g) === i), [scene]);

  const rotX = useSharedValue(15 * DEG);
  const rotY = useSharedValue(15 * DEG);
  const velX = useSharedValue(0);
  const velY = useSharedValue(0);
  const dragging = useSharedValue(false);
  const spin = useSharedValue(0);
  const hovered = useSharedValue(-1);
  const dirty = useSharedValue(true);
  const settling = useSharedValue(true);
  const widths = useSharedValue<number[]>([]);
  const [initialFrames] = useState(() => layoutFrames(scene, 15 * DEG, 15 * DEG, [], -1, [], 0));
  const frames = useSharedValue<Frame[]>(initialFrames);

  const widthsRef = useRef<number[]>([]);
  const lastTouch = useRef({ x: 0, y: 0, t: 0 });
  const travelled = useRef(0);

  useEffect(() => {
    spin.set(autoRotate && !reduceMotion && spotlight === null ? autoRotateSpeed : 0);
  }, [spin, autoRotate, autoRotateSpeed, reduceMotion, spotlight]);

  useEffect(() => {
    dirty.set(true);
  }, [dirty, scene]);

  const tick = useCallback(
    (info: FrameInfo) => {
      'worklet';
      const dt = Math.min(info.timeSincePreviousFrame ?? 16.7, 64);
      const k = dt / 16.7;
      let moved = dirty.get();
      if (!dragging.get()) {
        let vx = velX.get();
        let vy = velY.get();
        if (vx !== 0 || vy !== 0) {
          const keep = Math.pow(momentumDecay, k);
          vx *= keep;
          vy *= keep;
          if (Math.abs(vx) < 0.005 && Math.abs(vy) < 0.005) {
            vx = 0;
            vy = 0;
          }
          velX.set(vx);
          velY.set(vy);
          rotX.set(rotX.get() + vx * k * DEG);
          rotY.set(rotY.get() + vy * k * DEG);
          moved = true;
        }
        const speed = spin.get();
        if (speed !== 0) {
          rotY.set(rotY.get() + speed * k * DEG);
          moved = true;
        }
      }
      if (!moved && !settling.get()) return;
      dirty.set(false);
      const next = layoutFrames(scene, rotX.get(), rotY.get(), widths.get(), hovered.get(), frames.get(), dt);
      frames.set(next);
      settling.set(next.some((f) => Math.abs(f.t - f.l) > 0.004));
    },
    [scene, momentumDecay, dirty, dragging, velX, velY, rotX, rotY, spin, settling, widths, hovered, frames],
  );

  const frameCallback = useFrameCallback(tick);
  useEffect(() => {
    frameCallback.setActive(focused);
  }, [frameCallback, focused]);

  const nudge = useCallback(
    (dx: number, dy: number, dtMs: number) => {
      'worklet';
      const ax = -dy * dragSensitivity;
      const ay = dx * dragSensitivity;
      rotX.set(rotX.get() + ax * DEG);
      rotY.set(rotY.get() + ay * DEG);
      const perFrame = 16.7 / Math.max(dtMs, 8);
      velX.set(clamp(ax * perFrame, -maxRotationSpeed, maxRotationSpeed));
      velY.set(clamp(ay * perFrame, -maxRotationSpeed, maxRotationSpeed));
      dirty.set(true);
    },
    [dragSensitivity, maxRotationSpeed, rotX, rotY, velX, velY, dirty],
  );

  const onGrant = (e: GestureResponderEvent) => {
    lastTouch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() };
    travelled.current = 0;
    dragging.set(true);
    velX.set(0);
    velY.set(0);
    if (Platform.OS === 'web') setGrabbing(true);
  };

  const onMove = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    const now = Date.now();
    const dx = pageX - lastTouch.current.x;
    const dy = pageY - lastTouch.current.y;
    travelled.current += Math.abs(dx) + Math.abs(dy);
    scheduleOnUI(nudge, dx, dy, now - lastTouch.current.t);
    lastTouch.current = { x: pageX, y: pageY, t: now };
  };

  const onRelease = () => {
    // A finger that rested before lifting is placing the sphere, not flinging it.
    if (reduceMotion || Date.now() - lastTouch.current.t > 80) {
      velX.set(0);
      velY.set(0);
    }
    dragging.set(false);
    if (Platform.OS === 'web') setGrabbing(false);
  };

  const onMeasure = useCallback(
    (index: number, width: number) => {
      if (widthsRef.current[index] === width) return;
      widthsRef.current[index] = width;
      widths.set(widthsRef.current.slice());
      dirty.set(true);
    },
    [widths, dirty],
  );

  const onHover = useCallback(
    (index: number) => {
      hovered.set(index);
      dirty.set(true);
    },
    [hovered, dirty],
  );

  const onPressIn = useCallback(() => {
    travelled.current = 0;
  }, []);

  const onPress = useCallback(
    (index: number) => {
      const image = images[index];
      const frame = frames.get()[index];
      if (!image || !frame || travelled.current > 10 || depthOpacity(frame.d) < 0.3) return;
      setSpotlight(image);
    },
    [images, frames],
  );

  if (images.length === 0) return null;

  const hasSelection = images.some(isSelected);

  return (
    <>
      <View
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onGrant}
        onResponderMove={onMove}
        onResponderRelease={onRelease}
        onResponderTerminate={onRelease}
        style={[
          styles.stage,
          { width: containerSize, height: containerSize },
          Platform.OS === 'web' ? ({ cursor: grabbing ? 'grabbing' : 'grab' } as object) : null,
        ]}
      >
        {images.map((image, index) => (
          <SphereNode
            key={image.id}
            image={image}
            index={index}
            frames={frames}
            orb={orb}
            primary={primary[index] ?? true}
            selected={isSelected(image)}
            dimmed={hasSelection && !isSelected(image)}
            backdrop={backdrop}
            reduceMotion={reduceMotion}
            onPress={onPress}
            onPressIn={onPressIn}
            onHover={onHover}
          />
        ))}
        {showLabels ? (
          <View pointerEvents="none" style={styles.labels}>
            {images.map((image, index) =>
              image.title ? (
                <SphereLabel
                  key={image.id}
                  title={image.title}
                  index={index}
                  frames={frames}
                  widths={widths}
                  orb={orb}
                  halo={backdrop}
                  selected={isSelected(image)}
                  dimmed={hasSelection && !isSelected(image)}
                  onMeasure={onMeasure}
                />
              ) : null,
            )}
          </View>
        ) : null}
      </View>

      <Spotlight image={spotlight} onClose={() => setSpotlight(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  stage: { position: 'relative', alignSelf: 'center', userSelect: 'none' },
  fill: { width: '100%', height: '100%' },
  node: { position: 'absolute', left: 0, top: 0 },
  orb: { flex: 1, borderRadius: 999, borderWidth: 2, overflow: 'hidden' },
  ring: { position: 'absolute', top: -2.5, left: -2.5, right: -2.5, bottom: -2.5, borderRadius: 999, borderWidth: 2 },
  labels: { ...StyleSheet.absoluteFill, zIndex: 100 },
  label: {
    position: 'absolute',
    left: 0,
    top: 0,
    maxWidth: 112,
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    lineHeight: 14,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  labelSelected: { fontFamily: fonts.bold },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(10, 12, 24, 0.55)',
  },
  sheet: { width: '100%', maxWidth: 360, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sheetPhoto: { width: '100%', aspectRatio: 4 / 3 },
  badge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  badgeDot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 12 },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  sheetBody: { padding: 18, paddingTop: 16, gap: 6 },
  sheetTitle: { fontFamily: fonts.displayHeavy, fontSize: 22, lineHeight: 26 },
  sheetText: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 20 },
  sheetAction: { marginTop: 10 },
});
