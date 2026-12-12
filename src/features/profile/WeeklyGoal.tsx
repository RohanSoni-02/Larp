import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { Icon } from '@/src/components/Icon';
import { Sheet } from '@/src/components/Sheet';
import { Stepper } from '@/src/components/Stepper';
import { typography, useTheme } from '@/src/theme';

export function WeeklyGoal({ userId, days }: { userId: string; days: number }) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<number | null>(null);
  const client = useQueryClient();
  const key = `larpr:weekly-days:${userId}`;
  const goal = useQuery({
    queryKey: [key],
    networkMode: 'always',
    queryFn: async () => {
      const n = Number(await AsyncStorage.getItem(key));
      return Number.isInteger(n) && n >= 1 && n <= 7 ? n : null;
    },
  });
  const save = useMutation({
    networkMode: 'always',
    mutationFn: (n: number | null) => (n === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, String(n))),
    onSuccess: (_, n) => {
      client.setQueryData([key], n);
      setDraft(null);
    },
  });
  const reached = goal.data && days >= goal.data;
  const label = goal.data ? (reached ? 'Goal met' : `${days}/${goal.data} days`) : 'Set goal';
  const close = () => {
    if (!save.isPending) setDraft(null);
  };

  if (goal.isPending) return null;
  if (goal.isError) return <Button title="Retry goal" size="sm" variant="secondary" onPress={() => void goal.refetch()} />;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={goal.data ? `Edit weekly goal, ${days} of ${goal.data} days` : 'Set weekly goal'}
        onPress={() => {
          save.reset();
          setDraft(goal.data ?? 3);
        }}
        style={({ pressed }) => [styles.pill, { backgroundColor: colors.heroSurface, opacity: pressed ? 0.65 : 1 }]}
      >
        <Icon name={reached ? 'check-circle' : 'flag'} size={15} filled={!!reached} color={colors.accentStrong} />
        <Text style={[typography.subhead, { color: colors.accentStrong }]}>{label}</Text>
      </Pressable>
      <Sheet visible={draft !== null} title="Weekly goal" onClose={close}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={[typography.body, { color: colors.ink }]}>How many days a week do you want to practise?</Text>
          <View style={[styles.picker, { backgroundColor: colors.surface2 }]}>
            <Stepper
              label="practice days"
              value={draft === 1 ? '1 day' : `${draft ?? 3} days`}
              valueWidth={100}
              canDecrement={!save.isPending && (draft ?? 0) > 1}
              canIncrement={!save.isPending && (draft ?? 7) < 7}
              onDecrement={() => setDraft((d) => d && Math.max(1, d - 1))}
              onIncrement={() => setDraft((d) => d && Math.min(7, d + 1))}
            />
          </View>
          <Text style={[typography.callout, { color: colors.muted }]}>
            Any skill counts, once per day. Shields protect your streak but don’t count toward this goal. Each week starts on
            Monday.
          </Text>
          <Text style={[typography.footnote, { color: colors.muted }]}>Saved for your account on this device.</Text>
          {save.isError ? (
            <Text accessibilityRole="alert" style={{ color: colors.bad }}>
              Couldn’t save your goal. Try again.
            </Text>
          ) : null}
          <Button title="Save goal" loading={save.isPending} onPress={() => save.mutate(draft)} />
          {goal.data ? (
            <Button title="Remove goal" variant="ghost" disabled={save.isPending} onPress={() => save.mutate(null)} />
          ) : null}
        </ScrollView>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  pill: { minHeight: 40, paddingHorizontal: 12, borderRadius: 20, flexDirection: 'row', gap: 6, alignItems: 'center' },
  body: { gap: 14, paddingTop: 6 },
  picker: { padding: 20, borderRadius: 18, alignItems: 'center' },
});
