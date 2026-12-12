import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/src/features/auth/SessionProvider';
import { isSupabaseConfigured } from '@/src/lib/env';
import { useNow } from '@/src/lib/useNow';
import type { Profile } from '@/src/types/app';

import {
  castVouch,
  completeOnboarding,
  getFollowCounts,
  getGlowups,
  getMyProfile,
  getMyStreak,
  getProfileByHandle,
  getProfileStats,
  getSuggestedPeople,
  getVouches,
  markTourSeen,
  removeVouch,
  updateProfile,
  type OnboardingInput,
} from './api';
import { monday } from './practice';

function useMeId(): string | undefined {
  const { session } = useSession();
  return session?.user?.id;
}

export function useMyProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', userId],
    queryFn: () => getMyProfile(userId!),
    enabled: Boolean(userId),
  });
}

export function useProfileByHandle(handle: string | undefined) {
  return useQuery({
    queryKey: ['profile-handle', handle],
    queryFn: () => getProfileByHandle(handle!),
    enabled: isSupabaseConfigured && Boolean(handle),
  });
}

export function useFollowCounts(userId: string | undefined) {
  const meId = useMeId();
  return useQuery({
    queryKey: ['follow-counts', userId],
    queryFn: () => getFollowCounts(meId!, userId!),
    enabled: isSupabaseConfigured && Boolean(meId && userId),
  });
}

export function useProfileStats(userId: string | undefined) {
  const meId = useMeId();
  const weekStart = monday(new Date(useNow(30_000)));
  return useQuery({
    queryKey: ['profile-stats', userId, meId, weekStart.toISOString()],
    queryFn: () => getProfileStats(userId!, weekStart),
    enabled: isSupabaseConfigured && Boolean(meId && userId),
  });
}

export function useMyStreak() {
  const meId = useMeId();
  return useQuery({
    queryKey: ['streak', meId],
    queryFn: () => getMyStreak(meId!),
    enabled: isSupabaseConfigured && Boolean(meId),
  });
}

export function useVouches(userId: string | undefined) {
  const meId = useMeId();
  return useQuery({
    queryKey: ['vouches', userId],
    queryFn: () => getVouches(meId!, userId!),
    enabled: isSupabaseConfigured && Boolean(meId && userId),
  });
}

export function useGlowups(userId: string | undefined) {
  return useQuery({
    queryKey: ['glowups', userId],
    queryFn: () => getGlowups(userId!),
    enabled: isSupabaseConfigured && Boolean(userId),
  });
}

export function useSuggestedPeople(skillIds: string[], excludeUserId: string | undefined) {
  return useQuery({
    queryKey: ['suggested-people', skillIds.slice().sort(), excludeUserId],
    queryFn: () => getSuggestedPeople(skillIds, excludeUserId!),
    enabled: Boolean(excludeUserId) && skillIds.length > 0,
  });
}

export function useCompleteOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OnboardingInput) => completeOnboarding(input),
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ['profile', input.userId] });
    },
  });
}

/** Stamps `toured_at` in the cache first, so the tour can't re-trigger while the write is in flight. */
export function useMarkTourSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => markTourSeen(userId),
    onMutate: (userId) => {
      queryClient.setQueryData<Profile | null>(['profile', userId], (prev) =>
        prev ? { ...prev, toured_at: new Date().toISOString() } : prev,
      );
    },
  });
}

export function useVouchMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ voucheeId, skillId, undo }: { voucheeId: string; skillId: string; undo: boolean }) =>
      undo ? removeVouch(voucheeId, skillId) : castVouch(voucheeId, skillId),
    onSettled: (_d, _e, v) => {
      void qc.invalidateQueries({ queryKey: ['vouches', v.voucheeId] });
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: { display_name: string; bio: string } }) =>
      updateProfile(userId, input),
    // The name is embedded in feed posts, stories, comments and the inbox, not just the profile.
    onSettled: () => {
      void qc.invalidateQueries();
    },
  });
}
