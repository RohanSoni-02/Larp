import { addDays, startOfWeek } from 'date-fns';

import { dayKey } from '@/src/lib/format';

export const HISTORY_WEEKS = 14;

export type PracticeSession = {
  id: string;
  skill_id: string;
  started_at: string;
  duration_sec: number;
};

export function monday(date: Date) {
  return startOfWeek(date, { weekStartsOn: 1 });
}

/** Use calendar dates, not 24-hour offsets: local weeks can span a DST change. */
export function practiceHistory(sessions: PracticeSession[]) {
  const minutesByDay: Record<string, number> = {};
  const sessionsByDay: Record<string, PracticeSession[]> = {};
  let seconds = 0;
  for (const session of sessions) {
    const key = dayKey(session.started_at);
    (sessionsByDay[key] ??= []).push(session);
    minutesByDay[key] = (minutesByDay[key] ?? 0) + session.duration_sec / 60;
    seconds += session.duration_sec;
  }
  return { totalMinutes: Math.round(seconds / 60), sessionCount: sessions.length, minutesByDay, sessionsByDay };
}

export type ProfileStats = ReturnType<typeof practiceHistory>;

export function practiceWeek(stats: ProfileStats, date: Date) {
  const start = monday(date);
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index);
    const key = dayKey(day);
    return { day, key, sessions: stats.sessionsByDay[key] ?? [] };
  });
  const sessions = days.flatMap((d) => d.sessions);
  return {
    days,
    activeDays: days.filter((d) => d.sessions.length > 0).length,
    count: sessions.length,
    seconds: sessions.reduce((sum, s) => sum + s.duration_sec, 0),
  };
}
