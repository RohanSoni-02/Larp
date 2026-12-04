import { act, render, screen, userEvent } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Linking, Platform } from 'react-native';

import CaptureScreen from '@/app/session/capture';
import { useSessionStore } from '@/src/stores/session';

type CameraProps = {
  mode?: 'picture' | 'video';
  mute?: boolean;
  onCameraReady?: () => void;
  onMountError?: (e: { message: string }) => void;
  onRecordingProgress?: (e: { duration: number; fileSize: number }) => void;
};

jest.mock('expo-camera', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const mockCamera = {
    props: {} as Record<string, unknown>,
    takePictureAsync: jest.fn(),
    recordAsync: jest.fn(),
    stopRecording: jest.fn(),
  };
  class CameraView extends React.Component {
    static isAvailableAsync = jest.fn(async () => true);
    takePictureAsync(...args: unknown[]) {
      return mockCamera.takePictureAsync(...args);
    }
    recordAsync(...args: unknown[]) {
      return mockCamera.recordAsync(...args);
    }
    stopRecording() {
      mockCamera.stopRecording();
    }
    render() {
      mockCamera.props = this.props;
      return React.createElement(View, { testID: 'camera-preview' });
    }
  }
  return {
    CameraView,
    PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
    useCameraPermissions: jest.fn(),
    useMicrophonePermissions: jest.fn(),
    mockCamera,
  };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) },
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(() => ({})), VideoView: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Circle: () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/src/features/templates/alerts', () => ({ scheduleBlockAlerts: jest.fn(), cancelBlockAlerts: jest.fn() }));
jest.mock('@/src/theme/motion', () => ({ durations: {}, easings: {}, springs: {} }));
jest.mock('@/src/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/src/components/LiveDot', () => ({ LiveDot: () => null }));
jest.mock('@/src/components/Scrim', () => ({ Scrim: () => null }));
jest.mock('@/src/components/PressableScale', () => {
  const React = jest.requireActual('react');
  const { Pressable } = jest.requireActual('react-native');
  return { PressableScale: (props: Record<string, unknown>) => React.createElement(Pressable, props) };
});

type Permission = { granted: boolean; canAskAgain: boolean; status?: 'granted' | 'denied' | 'undetermined' };
const cameraModule = jest.requireMock('expo-camera') as {
  mockCamera: {
    props: CameraProps;
    takePictureAsync: jest.Mock;
    recordAsync: jest.Mock;
    stopRecording: jest.Mock;
  };
  useCameraPermissions: jest.Mock;
  useMicrophonePermissions: jest.Mock;
};
const camera = cameraModule.mockCamera;
const requestCamera = jest.fn();
const getCamera = jest.fn();
const requestMic = jest.fn();
const getMic = jest.fn();
const launchLibrary = ImagePicker.launchImageLibraryAsync as jest.Mock;

function permissions(cam: Permission | null, mic: Permission = { granted: true, canAskAgain: true }) {
  cameraModule.useCameraPermissions.mockReturnValue([cam, requestCamera, getCamera]);
  cameraModule.useMicrophonePermissions.mockReturnValue([mic, requestMic, getMic]);
}

async function cameraReady() {
  await act(async () => {
    camera.props.onCameraReady?.();
  });
}

const media = () => useSessionStore.getState().active?.localMedia;

beforeEach(() => {
  jest.clearAllMocks();
  useSessionStore.getState().begin({ skillId: 'skill-1' });
});

afterEach(() => {
  useSessionStore.getState().discard();
  jest.restoreAllMocks();
});

describe('session capture screen', () => {
  it('keeps the session clock on screen while the camera is open', async () => {
    permissions({ granted: true, canAskAgain: true });
    await render(<CaptureScreen />);
    expect(screen.getByRole('timer', { name: /Session running/ })).toBeOnTheScreen();
  });

  it('takes a photo, shows it for review and attaches it to the session', async () => {
    const user = userEvent.setup();
    permissions({ granted: true, canAskAgain: true });
    camera.takePictureAsync.mockResolvedValue({ uri: 'file:///photo.jpg', width: 1080, height: 1440 });
    await render(<CaptureScreen />);

    expect(screen.getByRole('button', { name: 'Take photo' })).toBeDisabled();
    await cameraReady();
    await user.press(screen.getByRole('button', { name: 'Take photo' }));

    expect(camera.takePictureAsync).toHaveBeenCalled();
    await user.press(await screen.findByRole('button', { name: 'Use photo' }));
    expect(media()).toEqual({ uri: 'file:///photo.jpg', kind: 'image', durationMs: null });
    expect(router.back).toHaveBeenCalled();
  });

  it('lets you retake before attaching anything', async () => {
    const user = userEvent.setup();
    permissions({ granted: true, canAskAgain: true });
    camera.takePictureAsync.mockResolvedValue({ uri: 'file:///photo.jpg', width: 1080, height: 1440 });
    await render(<CaptureScreen />);
    await cameraReady();
    await user.press(screen.getByRole('button', { name: 'Take photo' }));
    await user.press(await screen.findByRole('button', { name: 'Retake' }));

    expect(screen.getByRole('button', { name: 'Take photo' })).toBeOnTheScreen();
    expect(media()).toBeNull();
  });

  it('records a clip capped at 30 s and attaches it with its length', async () => {
    const user = userEvent.setup();
    permissions({ granted: true, canAskAgain: true });
    let finish: (clip: { uri: string }) => void = () => undefined;
    camera.recordAsync.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await render(<CaptureScreen />);

    await user.press(screen.getByRole('tab', { name: 'Video' }));
    expect(camera.props.mode).toBe('video');
    expect(camera.props.mute).toBe(false);
    await cameraReady();
    await user.press(screen.getByRole('button', { name: 'Start recording' }));

    expect(camera.recordAsync).toHaveBeenCalledWith({ maxDuration: 30, codec: 'avc1' });
    expect(screen.getByRole('timer', { name: /^Recording/ })).toBeOnTheScreen();
    await act(async () => {
      camera.props.onRecordingProgress?.({ duration: 12.4, fileSize: 1 });
    });
    await user.press(screen.getByRole('button', { name: 'Stop recording' }));
    expect(camera.stopRecording).toHaveBeenCalled();
    await act(async () => finish({ uri: 'file:///clip.mov' }));

    expect(await screen.findByText('00:12 clip')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Use clip' }));
    expect(media()).toEqual({ uri: 'file:///clip.mov', kind: 'video', durationMs: 12_400 });
    expect(router.back).toHaveBeenCalled();
  });

  it('asks for the microphone in video mode and records muted without it', async () => {
    const user = userEvent.setup();
    permissions({ granted: true, canAskAgain: true }, { granted: false, canAskAgain: true });
    await render(<CaptureScreen />);

    await user.press(screen.getByRole('tab', { name: 'Video' }));
    expect(requestMic).toHaveBeenCalled();
    expect(camera.props.mute).toBe(true);
    expect(screen.getByText('No microphone access, so clips record without sound.')).toBeOnTheScreen();
  });

  it('asks for camera access, with library upload as the way out', async () => {
    const user = userEvent.setup();
    permissions({ granted: false, canAskAgain: true });
    launchLibrary.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///library.jpg', width: 1, height: 1, type: 'image' }],
    });
    await render(<CaptureScreen />);

    expect(screen.getByRole('header', { name: 'Film your practice' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Allow camera' }));
    expect(requestCamera).toHaveBeenCalled();

    await user.press(screen.getByRole('button', { name: 'Upload from library instead' }));
    expect(media()).toEqual({ uri: 'file:///library.jpg', kind: 'image', durationMs: null });
    expect(router.back).toHaveBeenCalled();
  });

  it('sends people to Settings once camera access is blocked', async () => {
    const user = userEvent.setup();
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    permissions({ granted: false, canAskAgain: false });
    await render(<CaptureScreen />);

    await user.press(screen.getByRole('button', { name: 'Open Settings' }));
    expect(openSettings).toHaveBeenCalled();
  });

  it('gives browser guidance once a site has blocked the camera, since browsers never re-prompt', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    permissions({ granted: false, canAskAgain: true, status: 'denied' });
    await render(<CaptureScreen />);

    expect(screen.getByText(/blocked for this site/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Allow camera' })).not.toBeOnTheScreen();
  });

  it('falls back to the library when the camera fails to start', async () => {
    permissions({ granted: true, canAskAgain: true });
    await render(<CaptureScreen />);
    await act(async () => {
      camera.props.onMountError?.({ message: 'Camera in use' });
    });

    expect(screen.getByRole('header', { name: 'Camera unavailable' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Upload from library' })).toBeOnTheScreen();
  });

  it('explains when there is no session to attach proof to', async () => {
    permissions({ granted: true, canAskAgain: true });
    useSessionStore.getState().discard();
    await render(<CaptureScreen />);
    expect(screen.getByRole('header', { name: 'No session running' })).toBeOnTheScreen();
  });
});
