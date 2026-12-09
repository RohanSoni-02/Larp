import { addDays, isSameDay, startOfDay } from 'date-fns';
import { useMemo, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/src/components/Card';
import { Chip } from '@/src/components/Chip';
import { Stepper } from '@/src/components/Stepper';
import { useSkills } from '@/src/features/skills/hooks';
import { useMyPortfolio } from '@/src/features/trees/hooks';
import { useNow } from '@/src/lib/useNow';
import { fonts, GUTTER, useTheme } from '@/src/theme';

/** Shared pieces for the Arena "create" screens (rooms, guilds, meetups, quests, standards). */

export function FormIntro({ kicker, title, body }: { kicker?: string; title: string; body: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.intro}>
      {kicker ? (
        <Text style={[styles.kicker, { color: colors.accentStrong }]} numberOfLines={1}>
          {kicker}
        </Text>
      ) : null}
      <Text style={[styles.title, { color: colors.ink }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>{body}</Text>
    </View>
  );
}

export function FormLabel({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.label, { color: colors.muted }]}>{children}</Text>;
}

/**
 * Community content needs a skill everyone can see, so only approved skills
 * are offered. The caller's own skills come first.
 */
export function SkillPicker({
  value,
  onChange,
  allowAny = false,
}: {
  value: string | null;
  onChange: (skillId: string | null) => void;
  allowAny?: boolean;
}) {
  const { data: skills } = useSkills();
  const { data: portfolio } = useMyPortfolio();
  const ordered = useMemo(() => {
    const mine = new Set((portfolio ?? []).map((us) => us.skill_id));
    return [...(skills ?? [])].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  }, [skills, portfolio]);

  return (
    <View style={styles.wrap}>
      {allowAny ? <Chip size="sm" icon="layers" label="Any skill" selected={value === null} onPress={() => onChange(null)} /> : null}
      {ordered.map((s) => (
        <Chip key={s.id} size="sm" label={s.name} color={s.color} selected={value === s.id} onPress={() => onChange(s.id)} />
      ))}
    </View>
  );
}

/**
 * The skill a form starts on: the one passed in (the Arena's filter) if it is
 * approved, else the caller's first approved skill when `fromPortfolio`.
 */
export function useDefaultSkillId(preferred: string | undefined, { fromPortfolio = true } = {}): string | null {
  const { data: skills } = useSkills();
  const { data: portfolio } = useMyPortfolio();
  const approved = new Set((skills ?? []).map((s) => s.id));
  if (preferred && approved.has(preferred)) return preferred;
  if (!fromPortfolio) return null;
  return (portfolio ?? []).map((us) => us.skill_id).find((id) => approved.has(id)) ?? null;
}

const DAYS_AHEAD = 28;
const TIME_STEP = 15;

/** Tomorrow at 6 pm: a sensible first suggestion for a meetup. */
export function defaultMeetupTime(): Date {
  const d = addDays(startOfDay(new Date()), 1);
  d.setHours(18, 0, 0, 0);
  return d;
}

/** Day chips for the next four weeks plus a 15-minute time stepper. */
export function WhenPicker({ value, onChange }: { value: Date; onChange: (next: Date) => void }) {
  const { colors } = useTheme();
  const now = useNow(30_000);
  const days = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  }, []);
  const minutes = value.getHours() * 60 + value.getMinutes();

  const pickDay = (day: Date) => {
    const next = new Date(day);
    next.setHours(value.getHours(), value.getMinutes(), 0, 0);
    onChange(next);
  };
  const shiftTime = (delta: number) => {
    const m = Math.max(0, Math.min(24 * 60 - TIME_STEP, minutes + delta));
    const next = new Date(value);
    next.setHours(Math.floor(m / 60), m % 60, 0, 0);
    onChange(next);
  };
  const dayLabel = (day: Date, i: number) =>
    i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
  const inPast = value.getTime() <= now;

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.days} contentContainerStyle={styles.daysContent}>
        {days.map((day, i) => (
          <Chip key={day.toISOString()} size="sm" label={dayLabel(day, i)} selected={isSameDay(day, value)} onPress={() => pickDay(day)} />
        ))}
      </ScrollView>
      <Card variant="flat" style={styles.timeRow}>
        <Text style={[styles.timeLabel, { color: colors.ink }]}>Starts at</Text>
        <Stepper
          label="start time"
          value={value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
          valueWidth={92}
          canDecrement={minutes > 0}
          canIncrement={minutes < 24 * 60 - TIME_STEP}
          onDecrement={() => shiftTime(-TIME_STEP)}
          onIncrement={() => shiftTime(TIME_STEP)}
        />
      </Card>
      {inPast ? <Text style={[styles.warn, { color: colors.bad }]}>That time has already passed. Pick a later one.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: 4, marginBottom: 18 },
  kicker: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1.2, marginBottom: 4 },
  title: { fontFamily: fonts.displayHeavy, fontSize: 30, lineHeight: 34, letterSpacing: -0.15 },
  body: { fontFamily: fonts.body, fontSize: 14.5, marginTop: 8, lineHeight: 21 },
  label: { fontFamily: fonts.bodyMedium, fontSize: 13, marginBottom: 8, letterSpacing: -0.05 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 18 },
  days: { marginHorizontal: -GUTTER, flexGrow: 0 },
  daysContent: { gap: 6, paddingHorizontal: GUTTER },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, paddingVertical: 10 },
  timeLabel: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15 },
  warn: { fontFamily: fonts.body, fontSize: 13, marginTop: 8 },
});
