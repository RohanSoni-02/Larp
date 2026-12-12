import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import NewSessionScreen from '@/app/session/new';
import { useSessionStore } from '@/src/stores/session';
import { saveActiveSession } from '../api';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-notifications', () => ({ requestPermissionsAsync: jest.fn(async () => ({})) }));
jest.mock('expo-video-thumbnails', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/src/features/templates/alerts', () => ({ scheduleBlockAlerts: jest.fn(), cancelBlockAlerts: jest.fn() }));
jest.mock('@/src/features/templates/hooks', () => ({ useMyTemplates: () => ({ data: [] }) }));
jest.mock('@/src/features/auth/SessionProvider', () => ({ useSession: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/src/features/explore/hooks', () => ({ useLogStandardAttempt: () => ({}), useStandards: () => ({}) }));
jest.mock('@/src/features/session/api', () => ({ saveActiveSession: jest.fn(async () => ({ session_id: 'saved' })) }));
jest.mock('@/src/features/session/proof', () => ({ pickProofFromLibrary: jest.fn() }));
jest.mock('@/src/features/skills/hooks', () => ({ useUsableSkills: () => ({ data: [] }) }));
jest.mock('@/src/features/trees/hooks', () => ({
  useMyPortfolio: () => ({
    data: [{ skills: { id: 'p', name: 'Piano' } }, { skills: { id: 'g', name: 'Guitar' } }],
  }),
  useSkillTree: (id: string) => ({
    data: {
      branches: [
        {
          name: 'Basics',
          nodes: [{ id: `${id}-1`, name: 'Chords', state: 'available', sessionsLogged: 0, sessionsToLand: 5 }],
        },
      ],
    },
  }),
}));
jest.mock('@/src/theme/motion', () => ({ durations: {}, easings: {}, springs: {} }));
jest.mock('@/src/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/src/components/SkillPhoto', () => ({ SkillPhoto: () => null }));
jest.mock('@/src/components/ProgressBar', () => ({ ProgressBar: () => null }));
jest.mock('@/src/components/PressableScale', () => ({
  PressableScale: jest.requireActual('react-native').Pressable,
}));

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.press(button(name));
const active = () => useSessionStore.getState().active;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});
afterEach(async () => {
  await act(async () => useSessionStore.getState().discard());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('keeps setup untimed and carries the selected skill, node, plan and note into the saved session', async () => {
  await render(<NewSessionScreen />);
  await press('Pomodoro · 30m');
  await press('Chords · 0/5');
  await press('Guitar');
  expect(button('Free practice')).toBeSelected();
  await press('Chords · 0/5');
  await fireEvent.changeText(screen.getByLabelText('Session note'), 'Work on bar 12');
  expect(active()).toBeNull();
  await press('Start session');
  expect(active()).toMatchObject({ skillId: 'g', nodeId: 'g-1', plan: { name: 'Pomodoro' }, note: 'Work on bar 12' });
  await act(async () => {
    jest.advanceTimersByTime(59_000);
  });
  expect(button('Save session')).toBeDisabled();
  await press('Pause');
  await act(async () => {
    jest.advanceTimersByTime(5_000);
  });
  expect(button('Save session')).toBeDisabled();
  await press('Resume');
  await act(async () => {
    jest.advanceTimersByTime(1_000);
  });
  expect(button('Save session')).toBeEnabled();
  await press('Save session');
  expect(saveActiveSession).toHaveBeenCalledWith('me', expect.objectContaining({ nodeId: 'g-1', note: 'Work on bar 12' }));
  expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/session/celebration' }));
  expect(active()).toBeNull();
});

it('retains paused practice on back and requires confirmation to discard', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const view = await render(<NewSessionScreen />);
  await press('Start session');
  await press('Pause');
  const original = active();
  await press('Back');
  expect(router.back).toHaveBeenCalled();
  await view.unmount();
  await render(<NewSessionScreen />);
  expect(button('Resume')).toBeEnabled();
  await press('Discard');
  expect(active()).toBe(original);
  const choices = alert.mock.calls[0]?.[2];
  expect(choices?.[0]?.style).toBe('cancel');
  await act(async () => {
    choices?.[1]?.onPress?.();
  });
  expect(active()).toBeNull();
});
