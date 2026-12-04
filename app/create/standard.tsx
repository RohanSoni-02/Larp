import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { Card } from '@/src/components/Card';
import { Field } from '@/src/components/Field';
import { NavBar } from '@/src/components/Header';
import { Screen } from '@/src/components/Screen';
import { FormIntro, FormLabel, SkillPicker, useDefaultSkillId } from '@/src/features/explore/CreateForm';
import { useCreateStandard } from '@/src/features/explore/hooks';
import { goBack } from '@/src/lib/navigation';
import { fonts, useTheme } from '@/src/theme';

const RUNG_EXAMPLES = ['5 s negatives', '1 rep with a pause', '8 reps', '15 reps strict'];

export default function SetStandardScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ skillId?: string }>();
  const fallbackSkillId = useDefaultSkillId(params.skillId);
  const [pickedSkillId, setPickedSkillId] = useState<string | null>(null);
  const skillId = pickedSkillId ?? fallbackSkillId;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rungs, setRungs] = useState<string[]>(['', '', '', '']);
  const create = useCreateStandard();

  const filled = rungs.map((r) => r.trim()).filter(Boolean);
  const valid = Boolean(skillId) && title.trim().length >= 3 && description.trim().length > 0 && filled.length > 0;

  const submit = () => {
    if (!skillId) return;
    create.mutate(
      { skillId, title: title.trim(), description: description.trim(), ladder: filled },
      {
        onSuccess: () => goBack(),
        onError: (e) => Alert.alert('Could not set the standard', e instanceof Error ? e.message : 'Try again.'),
      },
    );
  };

  return (
    <Screen
      scroll
      header={<NavBar onClose={() => goBack()} />}
      footer={
        <Button title="Set standard" icon="medal" size="lg" onPress={submit} disabled={!valid || create.isPending} loading={create.isPending} />
      }
    >
      <FormIntro
        title="Set a standard"
        body="A fixed bar anyone can measure themselves against. People log a session, then pick the rung they reached."
      />
      <FormLabel>Skill</FormLabel>
      <SkillPicker value={skillId} onChange={setPickedSkillId} />
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder="e.g. First strict pull-up" />
      <Field
        label="How to attempt it"
        value={description}
        onChangeText={setDescription}
        maxLength={240}
        multiline
        placeholder="e.g. Dead hang start, chin over the bar, filmed side-on."
      />

      <FormLabel>Rungs, easiest first</FormLabel>
      <View style={{ gap: 8 }}>
        {rungs.map((rung, i) => (
          <Card key={i} variant="flat" style={styles.rung}>
            <View style={[styles.index, { backgroundColor: colors.surface3 }]}>
              <Text style={[styles.indexText, { color: colors.ink }]}>{i + 1}</Text>
            </View>
            <TextInput
              value={rung}
              onChangeText={(v) => setRungs((rs) => rs.map((r, j) => (j === i ? v : r)))}
              maxLength={40}
              placeholder={`e.g. ${RUNG_EXAMPLES[i]}`}
              placeholderTextColor={colors.subtle}
              selectionColor={colors.accent}
              accessibilityLabel={`Rung ${i + 1}`}
              style={[styles.rungInput, { color: colors.ink }]}
            />
          </Card>
        ))}
      </View>
      <Text style={[styles.hint, { color: colors.subtle }]}>Fill in at least one. Leave the rest blank if you don’t need them.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rung: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 12, paddingRight: 12 },
  index: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  indexText: { fontFamily: fonts.num, fontSize: 14 },
  rungInput: { flex: 1, minWidth: 0, fontFamily: fonts.bodyBold, fontSize: 15, paddingVertical: 6 },
  hint: { fontFamily: fonts.body, fontSize: 12.5, marginTop: 8 },
});
