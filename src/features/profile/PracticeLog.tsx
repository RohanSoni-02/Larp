import { addDays, format, subWeeks } from 'date-fns';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { Icon } from '@/src/components/Icon';
import { IconButton } from '@/src/components/IconButton';
import { Sheet } from '@/src/components/Sheet';
import { SkillPhoto } from '@/src/components/SkillPhoto';
import { usePortfolio } from '@/src/features/trees/hooks';
import { dayKey, formatDuration, formatTime } from '@/src/lib/format';
import { useSessionStore } from '@/src/stores/session';
import { fonts, typography, useTheme } from '@/src/theme';

import { HISTORY_WEEKS, monday, practiceWeek, type ProfileStats } from './practice';

export type LogSelection = { weeksAgo: number; day?: string };
type Week = ReturnType<typeof practiceWeek>;

export function weekSummary(week: Week) {
  return `${formatDuration(week.seconds)} in ${week.count} ${week.count === 1 ? 'session' : 'sessions'}`;
}

export function WeekStrip({
  week,
  selected,
  shields,
  onSelect,
}: {
  week: Week;
  selected?: string;
  shields?: string[];
  onSelect: (key: string) => void;
}) {
  const { colors } = useTheme();
  const today = dayKey(new Date());
  return (
    <View style={styles.row}>
      {week.days.map(({ day, key, sessions }) => {
        const practised = sessions.length > 0;
        const protectedDay = !practised && shields?.includes(key);
        const future = key > today;
        const current = key === (selected ?? today);
        const stamp = practised ? colors.accent : colors.heroSurface;
        const status = protectedDay ? 'Shield used' : `${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}`;
        return (
          <Pressable
            key={key}
            disabled={future}
            accessibilityRole="button"
            accessibilityState={{ disabled: future, selected: key === selected }}
            accessibilityLabel={`${format(day, 'EEEE d MMMM')}, ${key === today ? 'today, ' : ''}${status}`}
            onPress={() => onSelect(key)}
            style={({ pressed }) => [styles.day, { opacity: future ? 0.48 : pressed ? 0.65 : 1 }]}
          >
            <Text style={[typography.caption, { color: current ? colors.accentStrong : colors.muted }]}>
              {format(day, 'EEEEE')}
            </Text>
            <View style={[styles.outline, { borderColor: current ? colors.accent : 'transparent' }]}>
              <View style={[styles.stamp, { backgroundColor: stamp }]}>
                {practised ? (
                  <Icon name="check" size={17} color={colors.accentInk} weight="bold" />
                ) : protectedDay ? (
                  <Icon name="shield" filled size={16} color={colors.gold} />
                ) : (
                  <Text style={[styles.date, { color: colors.ink }]}>{day.getDate()}</Text>
                )}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function PracticeLog({
  userId,
  stats,
  initial,
  onClose,
}: {
  userId: string;
  stats: ProfileStats;
  initial: LogSelection;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { data: portfolio } = usePortfolio(userId);
  const active = useSessionStore((s) => !!s.active);
  const [{ weeksAgo, day }, select] = useState(initial);
  const start = subWeeks(monday(new Date()), weeksAgo);
  const week = practiceWeek(stats, start);
  const selected = week.days.find((d) => d.key === day);
  const shown = selected ? [selected] : [...week.days].reverse();
  const empty = shown.every((d) => !d.sessions.length);
  return (
    <Sheet
      visible
      title="Practice log"
      onClose={onClose}
      footer={
        <Button
          title={active ? 'Return to session' : 'New session'}
          icon={active ? 'timer' : 'play'}
          onPress={() => {
            onClose();
            router.push('/session/new');
          }}
        />
      }
    >
      <ScrollView key={`${weeksAgo}:${day}`} contentContainerStyle={styles.content}>
        <View style={[styles.week, { backgroundColor: colors.hero }]}>
          <View style={styles.row}>
            <IconButton
              name="back"
              size={18}
              accessibilityLabel="Previous week"
              disabled={weeksAgo === HISTORY_WEEKS - 1}
              onPress={() => select({ weeksAgo: weeksAgo + 1 })}
            />
            <View style={styles.summary}>
              <Text style={[typography.headline, { color: colors.ink }]}>
                {format(start, 'd MMM')} – {format(addDays(start, 6), 'd MMM')}
              </Text>
              <Text style={[typography.subhead, { color: colors.muted }]}>{weekSummary(week)}</Text>
            </View>
            <IconButton
              name="chevron-right"
              size={18}
              accessibilityLabel="Next week"
              disabled={!weeksAgo}
              onPress={() => select({ weeksAgo: weeksAgo - 1 })}
            />
          </View>
          <WeekStrip
            week={week}
            selected={selected?.key}
            onSelect={(key) => select({ weeksAgo, day: key === day ? undefined : key })}
          />
        </View>
        {selected ? (
          <Pressable onPress={() => select({ weeksAgo })} accessibilityRole="button" style={styles.clear}>
            <Text style={[typography.headline, { color: colors.accentStrong }]}>Show whole week</Text>
          </Pressable>
        ) : null}
        {empty ? (
          <Text style={[typography.body, { color: colors.muted, textAlign: 'center', paddingVertical: 24 }]}>
            {selected ? `No sessions on ${format(selected.day, 'EEEE d MMMM')}.` : 'No sessions this week.'}
          </Text>
        ) : null}
        {shown.map((d) =>
          d.sessions.length ? (
            <View key={d.key}>
              <Text style={[typography.subhead, { color: colors.muted }]}>{format(d.day, 'EEEE d MMMM')}</Text>
              {d.sessions.map((session) => {
                const skill = portfolio?.find((p) => p.skill_id === session.skill_id)?.skills;
                const duration = formatDuration(session.duration_sec);
                const at = formatTime(session.started_at);
                return (
                  <Pressable
                    key={session.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${skill?.name ?? 'practice'} session at ${at}, ${duration}`}
                    onPress={() => {
                      onClose();
                      router.push({ pathname: '/post/[id]', params: { id: session.id, kind: 'session' } });
                    }}
                    style={({ pressed }) => [styles.session, { borderColor: colors.line, opacity: pressed ? 0.6 : 1 }]}
                  >
                    {skill ? <SkillPhoto skill={skill} seed={session.id} style={styles.photo} /> : <Icon name="timer" />}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={[typography.headline, { color: colors.ink }]}>
                        {skill?.name ?? 'Practice'}
                      </Text>
                      <Text style={[typography.subhead, { color: colors.muted }]}>{at}</Text>
                    </View>
                    <Text style={[typography.headline, { color: colors.ink }]}>{duration}</Text>
                    <Icon name="chevron-right" size={16} color={colors.muted} />
                  </Pressable>
                );
              })}
            </View>
          ) : null,
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingVertical: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  day: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 3 },
  outline: { width: '100%', maxWidth: 40, aspectRatio: 1, borderWidth: 1.5, padding: 2, borderRadius: 14 },
  stamp: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  date: { fontFamily: fonts.num, fontSize: 15 },
  week: { gap: 12, padding: 12, borderRadius: 20 },
  summary: { flex: 1, alignItems: 'center' },
  clear: { alignSelf: 'center', padding: 10 },
  session: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  photo: { height: 46, width: 46, borderRadius: 12 },
});
