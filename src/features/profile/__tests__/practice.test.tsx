import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { practiceHistory, practiceWeek } from '../practice';
import { PracticeLog } from '../PracticeLog';
import { WeeklyGoal } from '../WeeklyGoal';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/src/features/trees/hooks', () => ({
  usePortfolio: () => ({ data: [{ skill_id: 'p', skills: { name: 'Piano' } }] }),
}));
jest.mock('@/src/stores/session', () => ({ useSessionStore: () => false }));
jest.mock('@/src/components/Sheet', () => ({
  Sheet: ({ children, visible, footer }: { children: ReactNode; visible: boolean; footer: ReactNode }) =>
    visible ? (
      <>
        {children}
        {footer}
      </>
    ) : null,
}));
jest.mock('@/src/theme/motion', () => ({ durations: {}, easings: {}, springs: {} }));
jest.mock('@/src/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/src/components/SkillPhoto', () => ({ SkillPhoto: () => null }));
jest.mock('@/src/components/PressableScale', () => ({
  PressableScale: jest.requireActual('react-native').Pressable,
}));

const session = (id: string, localTime: string, seconds: number, skill = 'p') => ({
  id,
  started_at: new Date(localTime).toISOString(),
  duration_sec: seconds,
  skill_id: skill,
});

const stats = practiceHistory([
  session('a', '2026-12-09T09:00:00', 600),
  session('b', '2026-12-07T13:00:00', 1500, 'g'),
  session('c', '2026-12-07T00:03:00', 300),
  session('d', '2026-12-06T23:50:00', 120),
]);

it('counts distinct local practice days across skills and starts a new week on Monday', () => {
  const week = practiceWeek(stats, new Date(2026, 11, 12));
  expect(week).toMatchObject({ activeDays: 2, count: 3, seconds: 2400 });
  expect(week.days.map((d) => d.key)).toEqual([
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
  ]);
  expect(stats.minutesByDay['2026-12-07']).toBe(30);
  expect(stats.totalMinutes).toBe(42);
  expect(practiceWeek(stats, new Date(2026, 11, 6)).count).toBe(1);
  expect(practiceWeek(stats, new Date(2026, 11, 14)).activeDays).toBe(0);
});

it('filters a day, browses weeks, and opens the correct session', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 12, 12) });
  try {
    const close = jest.fn();
    await render(<PracticeLog userId="me" stats={stats} initial={{ weeksAgo: 0 }} onClose={close} />);
    expect(screen.getByText('40 min in 3 sessions')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next week' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Sunday 13 December/ })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: /Monday 7 December/ }));
    expect(screen.queryByText('10 min')).toBeNull();
    expect(screen.getByText('25 min')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Show whole week'));
    expect(screen.getByText('10 min')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous week' }));
    expect(screen.getByText('2 min in 1 session')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Open Piano session/ }));
    expect(close).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith({ pathname: '/post/[id]', params: { id: 'd', kind: 'session' } });
  } finally {
    jest.useRealTimers();
  }
});

it('stores the weekly target per account, restores it and supports removing it', async () => {
  const defaultOptions = { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } };
  const goal = (userId: string, days: number) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions })}>
      <WeeklyGoal key={userId} userId={userId} days={days} />
    </QueryClientProvider>
  );
  const view = await render(goal('alice', 2));
  await fireEvent.press(await screen.findByText('Set goal'));
  await fireEvent.press(screen.getByRole('button', { name: 'Increase practice days' }));
  await fireEvent.press(screen.getByText('Save goal'));
  expect(await screen.findByText('2/4 days')).toBeOnTheScreen();
  expect(await AsyncStorage.getItem('larpr:weekly-days:alice')).toBe('4');
  await view.rerender(goal('bob', 4));
  expect(await screen.findByText('Set goal')).toBeOnTheScreen();
  await view.rerender(goal('alice', 4));
  await fireEvent.press(await screen.findByText('Goal met'));
  await fireEvent.press(screen.getByText('Remove goal'));
  expect(await screen.findByText('Set goal')).toBeOnTheScreen();
  expect(await AsyncStorage.getItem('larpr:weekly-days:alice')).toBeNull();
});
