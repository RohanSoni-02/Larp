import AsyncStorage from '@react-native-async-storage/async-storage';
import { uuid } from 'expo';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { cancelBlockAlerts, scheduleBlockAlerts } from '@/src/features/templates/alerts';
import type { SessionPlan } from '@/src/features/templates/blocks';

/**
 * The in-progress practice session. Persisted to AsyncStorage so a session
 * survives the app being backgrounded or killed, and syncs when back online.
 */
export type ActiveSession = {
  clientUuid: string;
  skillId: string;
  nodeId: string | null;
  label: string;
  roomId: string | null;
  /** Wall-clock ms when the current running stretch began (null when paused). */
  runningSince: number | null;
  /** Seconds banked while paused. */
  accumulatedSec: number;
  note: string;
  localMedia: { uri: string; kind: 'image' | 'video'; durationMs?: number | null } | null;
  landed: boolean;
  visibility: 'public' | 'followers' | 'private';
  plan?: SessionPlan | null;
  /** An Arena standard this session is an attempt at, and the rung reached (index into its ladder). */
  standardId?: string | null;
  standardRung?: number | null;
};

type SessionState = {
  active: ActiveSession | null;
  begin: (init: {
    skillId: string;
    note?: string;
    nodeId?: string | null;
    label?: string;
    roomId?: string | null;
    plan?: SessionPlan | null;
    standardId?: string | null;
  }) => void;
  /** Point the running session at a new skill/node/room/standard, keeping its time, note and proof. */
  retarget: (target: {
    skillId: string;
    nodeId?: string | null;
    label?: string;
    roomId?: string | null;
    standardId?: string | null;
  }) => void;
  toggle: () => void;
  addTenMinutes: () => void;
  setSkill: (skillId: string) => void;
  setNode: (nodeId: string | null) => void;
  setStandard: (standardId: string | null) => void;
  setStandardRung: (rung: number | null) => void;
  setNote: (note: string) => void;
  setMedia: (media: ActiveSession['localMedia']) => void;
  setLanded: (landed: boolean) => void;
  setVisibility: (v: ActiveSession['visibility']) => void;
  setPlan: (plan: SessionPlan | null) => void;
  discard: () => void;
};

export function elapsedSec(active: ActiveSession | null, now = Date.now()): number {
  if (!active) return 0;
  return active.accumulatedSec + (active.runningSince ? (now - active.runningSince) / 1000 : 0);
}

/** Re-sync the local block-boundary notifications with the session's state. */
function syncAlerts(active: ActiveSession | null): void {
  if (active?.plan && active.runningSince) void scheduleBlockAlerts(active.plan, elapsedSec(active));
  else void cancelBlockAlerts();
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => {
      const update = (fn: (a: ActiveSession) => ActiveSession, resync = false) => {
        const current = get().active;
        if (!current) return;
        const next = fn(current);
        set({ active: next });
        if (resync) syncAlerts(next);
      };
      return {
        active: null,
        begin: ({ skillId, note = '', nodeId = null, label = '', roomId = null, plan = null, standardId = null }) => {
          const active: ActiveSession = {
            clientUuid: uuid.v4(),
            skillId,
            nodeId,
            label,
            roomId,
            runningSince: Date.now(),
            accumulatedSec: 0,
            note,
            localMedia: null,
            landed: false,
            visibility: 'public',
            plan,
            standardId,
            standardRung: null,
          };
          set({ active });
          syncAlerts(active);
        },
        retarget: ({ skillId, nodeId = null, label = '', roomId = null, standardId = null }) =>
          update((a) => ({ ...a, skillId, nodeId, label, roomId, standardId, standardRung: null, landed: false })),
        toggle: () =>
          update(
            (a) =>
              a.runningSince
                ? { ...a, accumulatedSec: elapsedSec(a), runningSince: null }
                : { ...a, runningSince: Date.now() },
            true,
          ),
        addTenMinutes: () => update((a) => ({ ...a, accumulatedSec: a.accumulatedSec + 600 }), true),
        setSkill: (skillId) =>
          update((a) => a.skillId === skillId ? a : {
            ...a, skillId, label: '', nodeId: null, landed: false, roomId: null, standardId: null, standardRung: null,
          }),
        setNode: (nodeId) => update((a) => a.nodeId === nodeId ? a : { ...a, nodeId, landed: false }),
        setStandard: (standardId) => update((a) => ({ ...a, standardId, standardRung: null })),
        setStandardRung: (standardRung) => update((a) => ({ ...a, standardRung })),
        setNote: (note) => update((a) => ({ ...a, note })),
        setMedia: (localMedia) => update((a) => ({ ...a, localMedia })),
        setLanded: (landed) => update((a) => ({ ...a, landed })),
        setVisibility: (visibility) => update((a) => ({ ...a, visibility })),
        setPlan: (plan) => update((a) => ({ ...a, plan }), true),
        discard: () => {
          set({ active: null });
          void cancelBlockAlerts();
        },
      };
    },
    {
      name: 'larping-active-session',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
