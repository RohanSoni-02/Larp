import { addDays } from 'date-fns';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { Card } from '@/src/components/Card';
import { Field } from '@/src/components/Field';
import { NavBar } from '@/src/components/Header';
import { Screen } from '@/src/components/Screen';
import { Stepper } from '@/src/components/Stepper';
import { FormIntro, FormLabel, SkillPicker, useDefaultSkillId } from '@/src/features/explore/CreateForm';
import { useCreateQuest } from '@/src/features/explore/hooks';
import { goBack } from '@/src/lib/navigation';
import { fonts, useTheme } from '@/src/theme';

export default function SetQuestScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ skillId?: string }>();
  // A quest defaults to "any skill" unless the Arena was filtered to one.
  const fallbackSkillId = useDefaultSkillId(params.skillId, { fromPortfolio: false });
  const [picked, setPicked] = useState<{ skillId: string | null } | null>(null);
  const skillId = picked ? picked.skillId : fallbackSkillId;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [goalDays, setGoalDays] = useState(4);
  const create = useCreateQuest();

  const endsOn = addDays(new Date(), 6).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const valid = title.trim().length >= 3 && description.trim().length > 0;

  const submit = () =>
    create.mutate(
      { skillId, title: title.trim(), description: description.trim(), goalDays },
      {
        onSuccess: () => goBack(),
        onError: (e) => Alert.alert('Could not start the quest', e instanceof Error ? e.message : 'Try again.'),
      },
    );

  return (
    <Screen
      scroll
      header={<NavBar onClose={() => goBack()} />}
      footer={
        <Button title="Start quest" icon="flag" size="lg" onPress={submit} disabled={!valid || create.isPending} loading={create.isPending} />
      }
    >
      <FormIntro
        title="Set a quest"
        body={`A one-week challenge that runs from today until ${endsOn}. Anyone can join, and a day counts when they log a session. You’re in from the start.`}
      />
      <FormLabel>Skill</FormLabel>
      <SkillPicker allowAny value={skillId} onChange={(id) => setPicked({ skillId: id })} />
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder="e.g. Show up 4 days" />
      <Field
        label="What counts"
        value={description}
        onChangeText={setDescription}
        maxLength={240}
        multiline
        placeholder="e.g. Any length, any skill. Log a session on 4 different days."
      />
      <Card variant="flat" style={styles.goalRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.goalTitle, { color: colors.ink }]}>Days of practice</Text>
          <Text style={[styles.goalSub, { color: colors.muted }]}>Out of the 7 the quest runs</Text>
        </View>
        <Stepper
          label="days of practice"
          value={`${goalDays}`}
          valueWidth={36}
          canDecrement={goalDays > 1}
          canIncrement={goalDays < 7}
          onDecrement={() => setGoalDays((d) => Math.max(1, d - 1))}
          onIncrement={() => setGoalDays((d) => Math.min(7, d + 1))}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  goalTitle: { fontFamily: fonts.bodyBold, fontSize: 15 },
  goalSub: { fontFamily: fonts.body, fontSize: 13, marginTop: 2 },
});
