import {
  CameraView,
  PermissionStatus,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
} from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { Icon, type AppIconName } from '@/src/components/Icon';
import { IconButton } from '@/src/components/IconButton';
import { LiveDot } from '@/src/components/LiveDot';
import { PressableScale } from '@/src/components/PressableScale';
import { Scrim } from '@/src/components/Scrim';
import { MAX_CLIP_MS, MAX_CLIP_SEC, pickProofFromLibrary, type Proof } from '@/src/features/session/proof';
import { formatClock } from '@/src/lib/format';
import { useNow } from '@/src/lib/useNow';
import { elapsedSec, useSessionStore } from '@/src/stores/session';
import { fonts } from '@/src/theme';

const BG = '#000000';
const ACCENT = '#8C76FF';
const REC = '#FF3B30';
/** expo-camera can take photos in the browser but not record video. */
const CAN_RECORD = Platform.OS !== 'web';
/** 720p at 5 Mbps keeps a full 30 s clip around 20 MB, well under the 50 MiB upload cap. */
const VIDEO_BITRATE = 5_000_000;
const SHUTTER = 80;
const SHUTTER_RING = 4;

type Mode = 'picture' | 'video';

/**
 * In-app camera for proof, opened mid-session: a photo, or a clip of up to
 * 30 s. The session timer keeps running and stays on screen while filming.
 */
export default function CaptureScreen() {
  // Browsers may refuse the wake lock; leaving the screen then must not throw.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const insets = useSafeAreaInsets();
  const hasSession = useSessionStore((s) => Boolean(s.active));
  const setMedia = useSessionStore((s) => s.setMedia);
  const [cameraPerm, requestCamera, getCamera] = useCameraPermissions();
  const [micPerm, requestMic, getMic] = useMicrophonePermissions();

  const cameraRef = useRef<CameraView>(null);
  const [mode, setMode] = useState<Mode>('picture');
  const [facing, setFacing] = useState<CameraType>('back');
  const [flashOn, setFlashOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const recordedSec = useRef(0);
  const [captured, setCaptured] = useState<Proof | null>(null);

  // Coming back from the Settings app with access newly granted.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void getCamera();
      void getMic();
    });
    return () => sub.remove();
  }, [getCamera, getMic]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    CameraView.isAvailableAsync().then(
      (ok) => !ok && setUnavailable(true),
      () => setUnavailable(true),
    );
  }, []);

  const recording = recordingSince !== null;
  const canFlash = Platform.OS !== 'web' && facing === 'back';
  const muted = !micPerm?.granted;

  const attach = (proof: Proof) => {
    setMedia(proof);
    router.back();
  };

  const upload = async () => {
    const proof = await pickProofFromLibrary();
    if (proof) attach(proof);
  };

  const chooseMode = (next: Mode) => {
    if (next === mode || recording) return;
    setMode(next);
    if (next === 'video' && micPerm && !micPerm.granted && micPerm.canAskAgain) void requestMic();
  };

  const takePhoto = async () => {
    const camera = cameraRef.current;
    if (!camera || shooting) return;
    setShooting(true);
    try {
      const photo = await camera.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) setCaptured({ uri: photo.uri, kind: 'image', durationMs: null });
    } catch {
      Alert.alert('Could not take photo', 'Give it another go.');
    } finally {
      setShooting(false);
    }
  };

  const startRecording = async () => {
    const camera = cameraRef.current;
    if (!camera || recording) return;
    const startedAt = Date.now();
    recordedSec.current = 0;
    setRecordingSince(startedAt);
    try {
      const clip = await camera.recordAsync({
        maxDuration: MAX_CLIP_SEC,
        // H.264 rather than the iOS default HEVC, so clips play in every browser and on Android.
        ...(Platform.OS === 'ios' ? { codec: 'avc1' as const } : null),
      });
      if (clip?.uri) {
        const ms = recordedSec.current > 0 ? recordedSec.current * 1000 : Date.now() - startedAt;
        setCaptured({ uri: clip.uri, kind: 'video', durationMs: Math.min(MAX_CLIP_MS, Math.round(ms)) });
      }
    } catch {
      Alert.alert('Clip not saved', 'Try recording for a little longer, or upload a clip from your library.');
    } finally {
      setRecordingSince(null);
    }
  };

  const shutter = () => {
    if (mode === 'picture') void takePhoto();
    else if (recording) cameraRef.current?.stopRecording();
    else void startRecording();
  };

  const retake = () => {
    setCaptured(null);
    setReady(false);
  };

  if (!hasSession) {
    return (
      <Notice icon="timer" title="No session running" body="Start a session first, then film your practice from there.">
        <Action title="Back" tone="secondary" onPress={() => router.back()} />
      </Notice>
    );
  }

  if (captured) {
    return (
      <View style={styles.root}>
        <StatusBar style="light" />
        {captured.kind === 'image' ? (
          <Image
            source={{ uri: captured.uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
            accessibilityLabel="The photo you just took"
          />
        ) : (
          <ClipPreview uri={captured.uri} />
        )}
        <Scrim edge="top" extent={0.18} opacity={0.5} />
        <Scrim edge="bottom" extent={0.3} />
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <View style={styles.side} />
          <SessionClock />
          <View style={styles.side} />
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
          {captured.kind === 'video' && captured.durationMs ? (
            <Text style={styles.hint}>{formatClock(captured.durationMs / 1000)} clip</Text>
          ) : null}
          <View style={styles.reviewActions}>
            <Action title="Retake" icon="camera" tone="secondary" onPress={retake} style={styles.reviewAction} />
            <Action
              title={captured.kind === 'image' ? 'Use photo' : 'Use clip'}
              icon="check"
              onPress={() => attach(captured)}
              style={styles.reviewAction}
            />
          </View>
        </View>
      </View>
    );
  }

  if (unavailable) {
    return (
      <Notice
        icon="camera"
        title="Camera unavailable"
        body="We couldn't start a camera on this device. You can still add a photo or clip from your library."
      >
        <Action title="Upload from library" icon="photo" onPress={upload} />
        <Action title="Back to session" tone="secondary" onPress={() => router.back()} />
      </Notice>
    );
  }

  if (!cameraPerm) {
    return (
      <View style={[styles.root, styles.center]}>
        <StatusBar style="light" />
        <ActivityIndicator color="#fff" accessibilityLabel="Starting camera" />
      </View>
    );
  }

  if (!cameraPerm.granted) {
    // Browsers always report canAskAgain, but a site the user has blocked never prompts again.
    const blocked =
      !cameraPerm.canAskAgain || (Platform.OS === 'web' && cameraPerm.status === PermissionStatus.DENIED);
    const body = !blocked
      ? 'Allow camera access to take proof photos and clips without leaving your session.'
      : Platform.OS === 'web'
        ? 'Camera access is blocked for this site. Allow it in your browser’s site settings, then try again.'
        : 'Camera access is turned off for larpr. Turn it on in Settings to take proof photos and clips.';
    return (
      <Notice icon="camera" title="Film your practice" body={body}>
        {blocked && Platform.OS !== 'web' ? (
          <Action title="Open Settings" icon="settings" onPress={() => void Linking.openSettings()} />
        ) : (
          <Action title={blocked ? 'Try again' : 'Allow camera'} icon="camera" onPress={() => void requestCamera()} />
        )}
        <Action title="Upload from library instead" icon="photo" tone="secondary" onPress={upload} />
      </Notice>
    );
  }

  const hint =
    mode === 'picture'
      ? 'Your session timer keeps running while you shoot.'
      : muted
        ? 'No microphone access, so clips record without sound.'
        : `Prop your phone up and practise. Clips stop at ${MAX_CLIP_SEC} seconds.`;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        mode={mode}
        flash={canFlash && mode === 'picture' && flashOn ? 'on' : 'off'}
        enableTorch={canFlash && mode === 'video' && flashOn}
        mute={muted}
        videoQuality="720p"
        videoBitrate={VIDEO_BITRATE}
        onCameraReady={() => setReady(true)}
        onMountError={() => setUnavailable(true)}
        onRecordingProgress={(e) => {
          recordedSec.current = e.duration;
        }}
      />
      <Scrim edge="top" extent={0.18} opacity={0.5} />
      <Scrim edge="bottom" extent={0.38} />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.side}>
          {!recording ? (
            <IconButton name="close" variant="glass" size={18} onPress={() => router.back()} accessibilityLabel="Close camera" />
          ) : null}
        </View>
        <SessionClock />
        <View style={[styles.side, styles.sideEnd]}>
          {canFlash ? (
            <IconButton
              name={flashOn ? 'bolt' : 'flash-off'}
              filled={flashOn}
              variant="glass"
              size={18}
              onPress={() => setFlashOn((on) => !on)}
              accessibilityLabel={mode === 'video' ? `Torch ${flashOn ? 'on' : 'off'}` : `Flash ${flashOn ? 'on' : 'off'}`}
            />
          ) : null}
        </View>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
        {recordingSince !== null ? <RecordingClock since={recordingSince} /> : <Text style={styles.hint}>{hint}</Text>}
        {CAN_RECORD && !recording ? <ModeSwitch mode={mode} onChange={chooseMode} /> : null}
        <View style={styles.shutterRow}>
          <View style={styles.side}>
            {!recording ? (
              <IconButton
                name="photo"
                variant="glass"
                size={20}
                onPress={upload}
                accessibilityLabel="Upload from library"
                style={styles.sideButton}
              />
            ) : null}
          </View>
          <Shutter mode={mode} recordingSince={recordingSince} disabled={!ready || shooting} onPress={shutter} />
          <View style={[styles.side, styles.sideEnd]}>
            {!recording ? (
              <IconButton
                name="camera-flip"
                variant="glass"
                size={20}
                onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
                accessibilityLabel="Switch camera"
                style={styles.sideButton}
              />
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

function SessionClock() {
  const active = useSessionStore((s) => s.active);
  const now = useNow(1000);
  const running = Boolean(active?.runningSince);
  const clock = formatClock(elapsedSec(active, now));
  return (
    <View
      style={styles.pill}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`Session ${running ? 'running' : 'paused'}, ${clock}`}
    >
      {running ? <LiveDot size={7} color={ACCENT} /> : <Icon name="pause" size={10} color="#FFFFFF" />}
      <Text style={styles.pillLabel}>{running ? 'Practising' : 'Paused'}</Text>
      <Text style={styles.pillClock}>{clock}</Text>
    </View>
  );
}

function RecordingClock({ since }: { since: number }) {
  const now = useNow(250);
  const sec = Math.min(MAX_CLIP_SEC, (now - since) / 1000);
  return (
    <View
      style={[styles.pill, { backgroundColor: REC }]}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`Recording, ${Math.floor(sec)} of ${MAX_CLIP_SEC} seconds`}
    >
      <LiveDot size={7} color="#FFFFFF" />
      <Text style={styles.pillClock}>
        {formatClock(sec)} / {formatClock(MAX_CLIP_SEC)}
      </Text>
    </View>
  );
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <View style={styles.modes} accessibilityRole="tablist">
      {(['picture', 'video'] as const).map((m) => {
        const on = m === mode;
        return (
          <PressableScale
            key={m}
            onPress={() => onChange(m)}
            scale={0.95}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.mode, on && styles.modeOn]}
          >
            <Text style={[styles.modeText, on && styles.modeTextOn]}>{m === 'picture' ? 'Photo' : 'Video'}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

function Shutter({
  mode,
  recordingSince,
  disabled,
  onPress,
}: {
  mode: Mode;
  recordingSince: number | null;
  disabled: boolean;
  onPress: () => void;
}) {
  const recording = recordingSince !== null;
  const label = mode === 'picture' ? 'Take photo' : recording ? 'Stop recording' : 'Start recording';
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled && !recording}
      scale={0.92}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.shutter}
    >
      <View style={styles.shutterRing} />
      {recordingSince !== null ? <RecordRing since={recordingSince} /> : null}
      <View style={[styles.shutterCore, mode === 'video' && { backgroundColor: REC }, recording && styles.shutterCoreRec]} />
    </PressableScale>
  );
}

function RecordRing({ since }: { since: number }) {
  const now = useNow(100);
  const progress = Math.min(1, (now - since) / MAX_CLIP_MS);
  const r = (SHUTTER - SHUTTER_RING) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]} pointerEvents="none">
      <Svg width={SHUTTER} height={SHUTTER}>
        <Circle
          cx={SHUTTER / 2}
          cy={SHUTTER / 2}
          r={r}
          fill="none"
          stroke={REC}
          strokeWidth={SHUTTER_RING}
          strokeLinecap="round"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={circumference * (1 - progress)}
        />
      </Svg>
    </View>
  );
}

function ClipPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

function Action({
  title,
  icon,
  tone = 'primary',
  onPress,
  style,
}: {
  title: string;
  icon?: AppIconName;
  tone?: 'primary' | 'secondary';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <PressableScale
      onPress={onPress}
      scale={0.975}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[styles.action, tone === 'primary' ? styles.actionPrimary : styles.actionSecondary, style]}
    >
      {icon ? <Icon name={icon} size={17} color="#FFFFFF" weight="semibold" /> : null}
      <Text style={styles.actionText}>{title}</Text>
    </PressableScale>
  );
}

function Notice({ icon, title, body, children }: { icon: AppIconName; title: string; body: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, styles.notice, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}>
      <StatusBar style="light" />
      <IconButton name="close" variant="glass" size={18} onPress={() => router.back()} accessibilityLabel="Close camera" />
      <View style={styles.center}>
        <View style={styles.noticeIcon}>
          <Icon name={icon} size={28} color="#FFFFFF" />
        </View>
        <Text style={styles.noticeTitle} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.noticeBody}>{body}</Text>
      </View>
      <View style={styles.noticeActions}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  side: { width: 56, flexDirection: 'row', alignItems: 'center' },
  sideEnd: { justifyContent: 'flex-end' },
  sideButton: { width: 48, height: 48, borderRadius: 24 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    height: 32,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  pillLabel: { color: '#ffffffb3', fontFamily: fonts.bodyBold, fontSize: 13 },
  pillClock: { color: '#FFFFFF', fontFamily: fonts.num, fontSize: 17, fontVariant: ['tabular-nums'] },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 24, alignItems: 'center', gap: 14 },
  hint: { color: '#ffffffcc', fontFamily: fonts.body, fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  modes: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.42)' },
  mode: { paddingHorizontal: 16, height: 30, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  modeOn: { backgroundColor: '#FFFFFF' },
  modeText: { color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 13.5 },
  modeTextOn: { color: BG },
  shutterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
  shutter: { width: SHUTTER, height: SHUTTER, alignItems: 'center', justifyContent: 'center' },
  shutterRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: SHUTTER / 2,
    borderWidth: SHUTTER_RING,
    borderColor: '#FFFFFF',
  },
  shutterCore: { width: SHUTTER - 18, height: SHUTTER - 18, borderRadius: (SHUTTER - 18) / 2, backgroundColor: '#FFFFFF' },
  shutterCoreRec: { width: 30, height: 30, borderRadius: 8 },
  reviewActions: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  reviewAction: { flex: 1 },
  action: {
    flexDirection: 'row',
    gap: 8,
    height: 54,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  actionPrimary: { backgroundColor: ACCENT },
  actionSecondary: { backgroundColor: '#ffffff1f' },
  actionText: { color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 16, letterSpacing: -0.2 },
  notice: { paddingHorizontal: 24 },
  noticeIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: '#ffffff1a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  noticeTitle: { color: '#FFFFFF', fontFamily: fonts.displayHeavy, fontSize: 26, letterSpacing: -0.7, textAlign: 'center' },
  noticeBody: { color: '#ffffff99', fontFamily: fonts.body, fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 8 },
  noticeActions: { gap: 10 },
});
