import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert } from 'react-native';

import SavedScreen from '@/app/saved';
import { supabase } from '@/src/lib/supabase';
import { getSavedPractice } from '../api';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/src/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/src/lib/env', () => ({ isSupabaseConfigured: true }));
jest.mock('@/src/features/auth/SessionProvider', () => ({ useSession: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/src/features/media/public', () => ({ usePostMediaUrl: () => null }));
jest.mock('@/src/components/SkillPhoto', () => ({ SkillPhoto: () => null }));
jest.mock('@/src/components/Sheet', () => ({
  Sheet: ({ children, visible }: { children: ReactNode; visible: boolean }) => visible ? children : null,
}));
jest.mock('@/src/theme/motion', () => ({ durations: {}, easings: {}, springs: {} }));
jest.mock('@/src/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/src/components/PressableScale', () => ({
  PressableScale: jest.requireActual('react-native').Pressable,
}));
let mockActive = false;
jest.mock('@/src/stores/session', () => ({ useSessionStore: () => mockActive }));

const session = {
  id: 's', user_id: 'other', skill_id: 'p', skills: { name: 'Piano' }, node_id: 'n',
  profiles: { handle: 'ari' }, started_at: '2025-01-01T10:00:00Z', duration_sec: 1200, note: 'Quiet hands',
};
const check = {
  id: 'c', user_id: 'other', skill_id: 'g', skills: { name: 'Guitar' },
  profiles: { handle: 'bea' }, posted_at: '2025-01-02T10:00:00Z',
};
const rows = [
  { session, collection_name: 'Drills' },
  { session: null, check_post: null },
  { check_post: check, collection_name: null },
];
const db = {
  select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(),
  range: jest.fn(), update: jest.fn().mockReturnThis(), delete: jest.fn().mockReturnThis(),
  match: jest.fn().mockReturnThis(), single: jest.fn().mockResolvedValue({ error: null }),
};
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

beforeEach(() => {
  jest.clearAllMocks();
  mockActive = false;
  (supabase.from as jest.Mock).mockReturnValue(db);
  db.range.mockResolvedValue({ data: rows });
});

async function openLibrary() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><SavedScreen /></QueryClientProvider>);
  await screen.findByText('All saved · 2');
}

it('pages past unavailable targets and loads older sessions and checks in bookmark order', async () => {
  db.range.mockResolvedValueOnce({ data: Array(100).fill({ session: null, check_post: null }) });
  const result = await getSavedPractice('me');
  expect(supabase.from).toHaveBeenCalledWith('saves');
  expect(db.eq).toHaveBeenCalledWith('user_id', 'me');
  expect(db.range).toHaveBeenLastCalledWith(100, 199);
  expect(result).toMatchObject([
    { kind: 'session', id: 's', minutes: 20, nodeId: 'n', collection: 'Drills' },
    { kind: 'larp_check', id: 'c', collection: null },
  ]);
});

it('filters by collection and note, links the original and builds the right practice draft', async () => {
  await openLibrary();
  await press('Drills');
  expect(screen.queryByText('Guitar')).toBeNull();
  await press('All saved · 2');
  const search = screen.getByLabelText('Search saved practice');
  await fireEvent.changeText(search, 'quiet');
  expect(screen.queryByText('Guitar')).toBeNull();
  await press('Open Piano by @ari');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/post/[id]', params: { id: 's', kind: 'session' } });
  await fireEvent.changeText(search, '@bea');
  await press('Practise this');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/session/new', params: { savedId: 'c', savedKind: 'larp_check' } });
});

it('saves a trimmed collection on the right check and refreshes the picker', async () => {
  await openLibrary();
  await press('Organise Guitar by @bea');
  await fireEvent.changeText(screen.getByLabelText('New collection'), '  Fingerstyle ');
  db.range.mockResolvedValue({ data: [rows[0], { ...rows[2], collection_name: 'Fingerstyle' }] });
  await press('Save to collection');
  await waitFor(() => expect(screen.getAllByText('Fingerstyle')).toHaveLength(2));
  expect(db.update).toHaveBeenCalledWith({ collection_name: 'Fingerstyle' });
  expect(db.match).toHaveBeenCalledWith({ user_id: 'me', larp_check_id: 'c' });
});

it('returns to an existing timer and requires confirmation before removing a bookmark', async () => {
  mockActive = true;
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  try {
    await openLibrary();
    await press('Drills');
    await press('Return to session');
    expect(router.push).toHaveBeenCalledWith('/session/new');
    await press('Unsave Piano by @ari');
    expect(db.delete).not.toHaveBeenCalled();
    db.range.mockResolvedValue({ data: [rows[2]] });
    alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
    await screen.findByText('All saved · 1');
    expect(db.delete).toHaveBeenCalled();
    expect(db.match).toHaveBeenCalledWith({ user_id: 'me', session_id: 's' });
    expect(screen.getByText('Guitar')).toBeOnTheScreen();
  } finally {
    alert.mockRestore();
  }
});
