import { format, isToday, isYesterday } from 'date-fns';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { nextPracticeNode } from '@/src/features/trees/next';
import { formatDuration } from '@/src/lib/format';
import { typography, useTheme } from '@/src/theme';
import type { SkillTree } from '@/src/types/app';

import type { LastPractice } from './lastPractice';

type Props = {
  last: LastPractice;
  tree: SkillTree;
  onStart: (minutes: number, nodeId: string | null) => void;
};

export function ContinuePractice({ last, tree, onStart }: Props) {
  const { colors } = useTheme();
  const date = new Date(last.started_at);
  const when = isToday(date) ? 'Today' : isYesterday(date) ? 'Yesterday' : format(date, 'd MMM yyyy');
  const minutes = Math.max(1, Math.round(last.duration_sec / 60));
  const previous = tree.branches.flatMap((b) => b.nodes).find((n) => n.id === last.node_id);
  const repeat = previous?.state === 'available' || previous?.state === 'in_progress' ? previous : null;
  const next = nextPracticeNode(tree);
  const suggest = next && (next.id !== repeat?.id || minutes !== 15);

  return (
    <View style={[styles.card, { backgroundColor: colors.accentSoft }]}>
      <Text style={[typography.title3, { color: colors.ink }]}>Continue where you left off</Text>
      <Text style={[typography.subhead, { color: colors.muted }]}>
        {when} · {formatDuration(last.duration_sec)}{previous ? ` · ${previous.name}` : ''}
      </Text>
      {last.note ? <Text style={[typography.body, { color: colors.ink }]}>{last.note}</Text> : null}
      {next ? (
        <Text style={[typography.subhead, { color: colors.accentStrong }]}>
          Up next: {next.name} · {next.sessionsLogged}/{next.sessionsToLand} sessions
        </Text>
      ) : null}
      <View style={styles.actions}>
        {suggest ? (
          <Button title="Start 15 min" icon="play" size="sm"
            accessibilityLabel={`Start 15 min of ${next.name}`} onPress={() => onStart(15, next.id)} />
        ) : null}
        <Button title={`${last.node_id && !repeat ? 'Repeat time' : 'Repeat'} · ${minutes} min`}
          size="sm" variant={suggest ? 'secondary' : 'primary'} onPress={() => onStart(minutes, repeat?.id ?? null)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 7, marginTop: 16, padding: 16, borderRadius: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 5 },
});
