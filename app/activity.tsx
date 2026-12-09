import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/Avatar';
import { Screen } from '@/src/components/Screen';
import { EmptyState } from '@/src/components/EmptyState';
import { NavBar } from '@/src/components/Header';
import { useActivity, useMarkActivityRead } from '@/src/features/activity/hooks';
import { TIER_NAMES } from '@/src/gamification/constants';
import { formatRelativeTime } from '@/src/lib/format';
import { goBack } from '@/src/lib/navigation';
import { fonts, useTheme } from '@/src/theme';
import type { ActivityItem } from '@/src/types/app';

function copy(item: ActivityItem): string {
  const name = item.actorName ?? 'Someone';
  switch (item.type) {
    case 'follow':
      return `${name} started following you`;
    case 'kudos':
      return item.data.label ? `${name} gave you kudos: “${String(item.data.label)}”` : `${name} gave you kudos`;
    case 'comment':
      return `${name} ${item.data.reply ? 'replied' : 'commented'}: “${String(item.data.body ?? '')}”`;
    case 'tier_up': {
      const tier = typeof item.data.tier === 'number' ? TIER_NAMES[item.data.tier] : undefined;
      return `You reached ${tier ?? 'a new tier'} in ${String(item.data.skill_name ?? 'a skill')}`;
    }
    case 'vouch':
      return `${name} vouched for your ${String(item.data.skill_name ?? 'skill')}`;
    case 'larp_check':
      return '⚡ Larp Check is live. Two minutes.';
    case 'system': {
      const skill = String(item.data.skill_name ?? 'a skill');
      if (item.data.kind === 'level_up') return `Larper level ${String(item.data.level ?? '')}. Keep going`;
      if (item.data.kind === 'feedback_request') return `🎓 ${name} asked for your feedback on ${skill}`;
      if (item.data.kind === 'feedback_answered') return `🎓 ${name} answered your ${skill} question`;
      if (item.data.kind === 'feedback_declined') return `${name} can’t review your ${skill} session right now`;
      return String(item.data.body ?? 'Update from larpr');
    }
    default:
      return `${name} did something`;
  }
}

export default function ActivityScreen() {
  const { colors } = useTheme();
  const { data: items } = useActivity();
  const markRead = useMarkActivityRead();

  useEffect(() => {
    if ((items ?? []).some((i) => i.unread)) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items?.length]);

  return (
    <Screen scroll header={<NavBar onBack={() => goBack()} />}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>Activity</Text>
      </View>
      {(items ?? []).length === 0 ? (
        <EmptyState icon="bell" title="Nothing yet" body="Post a session and the kudos will come." />
      ) : (
        (items ?? []).map((item) => (
          <Pressable
            key={item.id}
            style={({ pressed }) => [styles.row, { borderBottomColor: colors.line }, pressed && { opacity: 0.6 }]}
            onPress={() => {
              const sessionId = typeof item.data.session_id === 'string' ? item.data.session_id : null;
              const larpCheckId = typeof item.data.larp_check_id === 'string' ? item.data.larp_check_id : null;
              if (sessionId) router.push({ pathname: '/post/[id]', params: { id: sessionId, kind: 'session' } });
              else if (larpCheckId) router.push({ pathname: '/post/[id]', params: { id: larpCheckId, kind: 'larp_check' } });
              else if (item.type === 'larp_check') router.push('/larp-check');
              else if (item.type === 'system' && String(item.data.kind ?? '').startsWith('feedback_')) router.push('/mentorship');
              else if (item.actorId) router.push({ pathname: '/user/[id]', params: { id: item.actorId } });
            }}
          >
            <Avatar name={item.actorName ?? '⚡'} color={item.actorColor ?? '#5B3DF5'} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.text, { color: colors.ink }]}>{copy(item)}</Text>
              <Text style={[styles.time, { color: colors.muted }]}>{formatRelativeTime(item.at)}</Text>
            </View>
            {item.unread ? <View style={[styles.dot, { backgroundColor: colors.accent }]} accessibilityLabel="Unread" /> : null}
          </Pressable>
        ))
      )}
      <View style={{ height: 24 }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontFamily: fonts.displayHeavy, fontSize: 30, lineHeight: 34, letterSpacing: -0.15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 20 },
  time: { fontFamily: fonts.body, fontSize: 12.5, marginTop: 2 },
  dot: { width: 9, height: 9, borderRadius: 5 },
});
