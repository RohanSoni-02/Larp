import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';

import { TabBar } from '../TabBar';
import { TabHeader } from '../TabHeader';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  useReducedMotion: () => true,
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (fn: () => unknown) => fn(),
}));
jest.mock('@/src/theme/motion', () => ({ durations: {}, easings: {}, springs: {} }));
jest.mock('@/src/components/PressableScale', () => ({
  PressableScale: jest.requireActual('react-native').Pressable,
}));
jest.mock('@/src/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/src/components/Avatar', () => ({ Avatar: () => null }));
jest.mock('@/src/features/auth/SessionProvider', () => ({ useSession: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/src/features/profile/hooks', () => ({ useMyProfile: () => ({ data: { xp_total: 100 } }) }));
jest.mock('@/src/features/media/public', () => ({ officialMediaUrl: () => null }));
jest.mock('@/src/lib/useNow', () => ({ useNow: () => 120_000 }));

let mockSession: { runningSince: number | null; accumulatedSec: number } | null = null;
jest.mock('@/src/stores/session', () => ({
  useSessionStore: (select: (state: unknown) => unknown) => select({ active: mockSession }),
  elapsedSec: (session: NonNullable<typeof mockSession>, now: number) =>
    session.accumulatedSec + (session.runningSince ? (now - session.runningSince) / 1000 : 0),
}));

const routes = ['index', 'explore', 'start', 'arena', 'trees', 'profile'].map((name) => ({ key: name, name }));
const navigateToTab = jest.fn();
const emit = jest.fn(({ target }) => ({ defaultPrevented: target === 'start' }));

function bar(index: number) {
  const props = {
    state: { index, routes },
    descriptors: Object.fromEntries(routes.map(({ name }) => [name, { options: { title: name } }])),
    emitter: { emit },
    navigateToTab,
    insets: { bottom: 34 },
  } as unknown as BottomTabBarProps;
  return <TabBar {...props} />;
}

beforeEach(() => {
  mockSession = null;
  jest.clearAllMocks();
});

it('places Play between two pairs of tabs and honours the session modal listener', async () => {
  await render(bar(0));
  const controls = screen.getAllByLabelText(/^(index|explore|Start a practice session|arena|trees)$/);
  expect(controls.map((c) => c.props.accessibilityLabel)).toEqual([
    'index',
    'explore',
    'Start a practice session',
    'arena',
    'trees',
  ]);
  expect(screen.getAllByRole('tab')).toHaveLength(4);
  await fireEvent.press(screen.getByRole('button', { name: 'Start a practice session' }));
  expect(emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'start', canPreventDefault: true });
  expect(navigateToTab).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('tab', { name: 'arena' }));
  expect(navigateToTab).toHaveBeenCalledWith('arena');
});

it('shows running and paused time without selecting a tab on Profile', async () => {
  mockSession = { runningSince: 60_000, accumulatedSec: 3 };
  const view = await render(bar(5));
  expect(screen.queryAllByRole('tab', { selected: true })).toHaveLength(0);
  expect(screen.getByRole('button', { name: /Return to running/ })).toBeOnTheScreen();
  expect(screen.getByText('01:03')).toBeOnTheScreen();
  mockSession = { runningSince: null, accumulatedSec: 65 };
  await view.rerender(bar(5));
  expect(screen.getByText('01:05')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: /Return to paused/ }));
  expect(emit).toHaveBeenCalledWith(expect.objectContaining({ target: 'start' }));
});

it('opens the existing profile route from the header avatar', async () => {
  await render(<TabHeader title="Explore" />);
  await fireEvent.press(screen.getByRole('button', { name: 'Your profile, level 2' }));
  expect(router.navigate).toHaveBeenCalledWith('/(tabs)/profile');
});
