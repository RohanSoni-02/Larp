import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** An invite opened before sign-up; applied once the new user is onboarded. */
export type PendingInvite = { from: string; skill: string | null };

type InviteState = {
  pending: PendingInvite | null;
  /** An existing member went to sign in from the invite; show it to them once they're back. */
  resumeAfterSignIn: boolean;
  setPending: (invite: PendingInvite | null) => void;
  setResumeAfterSignIn: (resume: boolean) => void;
};

export const useInviteStore = create<InviteState>()(
  persist(
    (set) => ({
      pending: null,
      resumeAfterSignIn: false,
      setPending: (pending) => set(pending ? { pending } : { pending, resumeAfterSignIn: false }),
      setResumeAfterSignIn: (resumeAfterSignIn) => set({ resumeAfterSignIn }),
    }),
    { name: 'larping-pending-invite', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
