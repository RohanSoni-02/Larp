import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import NewSessionScreen from '@/app/session/new';
import { useSessionStore } from '@/src/stores/session';
import { saveActiveSession } from '../api';
import type { LastPractice } from '../lastPractice';

let mockParams: Record<string, string> = {};
let mockLast: LastPractice | null;
const previous = {
  skill_id: 'g', node_id: 'g-1', started_at: '2026-12-06T09:00:00Z', duration_sec: 1195, note: 'Bar 12 was tricky',
};

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/src/features/session/lastPractice', () => ({
  useLastPractice: (user?: string, skill?: string) => ({
    data: user && (!skill || mockLast?.skill_id === skill) ? mockLast : null,
  }),
}));
jest.mock('@/src/features/posts/hooks', () => ({
  useSavedPractice: () => ({ data: [
    { id: 's', kind: 'session', skillId: 'v', authorName: 'Ari', nodeId: 'locked', minutes: 23, note: 'Their note' },
    { id: 'c', kind: 'larp_check', skillId: 'p', authorName: 'Ari', minutes: 0 },
  ] }),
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
jest.mock('@/src/features/skills/hooks', () => ({ useUsableSkills: () => ({ data: [{ id: 'v', name: 'Violin' }] }) }));
jest.mock('@/src/features/trees/hooks', () => ({
  useMyPortfolio: () => ({
    data: [{ skills: { id: 'p', name: 'Piano' } }, { skills: { id: 'g', name: 'Guitar' } }],
  }),
  useSkillTree: (id: string) => ({
    data: {
      branches: [
        {
          name: 'Basics',
          nodes: [
            { id: `${id}-1`, name: 'Chords', state: 'available', sessionsLogged: 0, sessionsToLand: 5 },
            { id: `${id}-2`, name: 'Scales', state: 'in_progress', sessionsLogged: 3, sessionsToLand: 4 },
            { id: 'locked', name: 'Solo', state: 'locked', sessionsLogged: 0, sessionsToLand: 5 },
          ],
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
  mockLast = null;
  mockParams = {};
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

it('defaults to the latest skill, switches history, and repeats only the duration and available focus', async () => {
  mockLast = previous;
  await render(<NewSessionScreen />);
  expect(button('Guitar')).toBeSelected();
  expect(screen.getByText(previous.note)).toBeOnTheScreen();
  expect(screen.getByLabelText('Session note')).toHaveDisplayValue('');
  await press('Piano');
  expect(screen.queryByText(previous.note)).toBeNull();
  await press('Guitar');
  await fireEvent.changeText(screen.getByLabelText('Session note'), 'New note');
  await press('Repeat · 20 min');
  expect(active()).toMatchObject({
    skillId: 'g', nodeId: 'g-1', note: 'New note', plan: { blocks: [{ minutes: 20 }] },
    accumulatedSec: 0, landed: false, localMedia: null,
  });
  expect(button('Save session')).toBeDisabled();
  expect(screen.queryByText('Continue where you left off')).toBeNull();
});

it('suggests the unfinished tree objective even when the previous focus is locked', async () => {
  mockLast = { ...previous, node_id: 'locked' };
  await render(<NewSessionScreen />);
  await press('Start 15 min of Scales');
  expect(active()).toMatchObject({ nodeId: 'g-2', note: '', plan: { blocks: [{ minutes: 15 }] } });
});

it('opens a saved skill outside the portfolio as an editable draft and never copies the author’s note', async () => {
  mockParams = { savedId: 's', savedKind: 'session' };
  await render(<NewSessionScreen />);
  expect(active()).toBeNull();
  expect(button('Violin')).toBeSelected();
  expect(button('Scales · 3/4')).toBeSelected();
  expect(button('Timed practice · 23m')).toBeSelected();
  await fireEvent.press(screen.getByText('Their note'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/post/[id]', params: { id: 's', kind: 'session' } });
  await press('Free practice');
  await press('Start session');
  expect(active()).toMatchObject({ skillId: 'v', nodeId: null, note: '', plan: { blocks: [{ minutes: 23 }] } });
});

it('gives a saved Larp Check an adjustable 15-minute plan', async () => {
  mockParams = { savedId: 'c', savedKind: 'larp_check' };
  await render(<NewSessionScreen />);
  expect(button('Timed practice · 15m')).toBeSelected();
  await press('Free timer');
  await press('Start session');
  expect(active()).toMatchObject({ skillId: 'p', nodeId: 'p-2', plan: null });
});
