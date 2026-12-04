import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { Card } from '@/src/components/Card';
import { Field } from '@/src/components/Field';
import { NavBar } from '@/src/components/Header';
import { Screen } from '@/src/components/Screen';
import {
  defaultMeetupTime,
  FormIntro,
  FormLabel,
  SkillPicker,
  useDefaultSkillId,
  WhenPicker,
} from '@/src/features/explore/CreateForm';
import { useCreateGuild, useScheduleMeetup } from '@/src/features/explore/hooks';
import { goBack } from '@/src/lib/navigation';
import { useNow } from '@/src/lib/useNow';
import { fonts, useTheme } from '@/src/theme';

export default function StartGuildScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ skillId?: string }>();
  const fallbackSkillId = useDefaultSkillId(params.skillId);
  const [pickedSkillId, setPickedSkillId] = useState<string | null>(null);
  const skillId = pickedSkillId ?? fallbackSkillId;

  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [place, setPlace] = useState('');
  const [description, setDescription] = useState('');
  const [withMeetup, setWithMeetup] = useState(true);
  const [when, setWhen] = useState(defaultMeetupTime);

  const create = useCreateGuild();
  const schedule = useScheduleMeetup();
  const now = useNow(30_000);
  const busy = create.isPending || schedule.isPending;
  const valid = Boolean(skillId) && name.trim().length >= 3 && (!withMeetup || when.getTime() > now);

  const submit = async () => {
    if (!skillId) return;
    let guildId: string;
    try {
      guildId = await create.mutateAsync({
        name: name.trim(),
        skillId,
        city: city.trim(),
        place: place.trim(),
        description: description.trim(),
      });
    } catch (e) {
      Alert.alert('Could not start the guild', e instanceof Error ? e.message : 'Try again.');
      return;
    }
    if (withMeetup) {
      try {
        await schedule.mutateAsync({ guildId, startsAt: when });
      } catch (e) {
        Alert.alert(
          'Guild started, meetup not scheduled',
          `${e instanceof Error ? e.message : 'Something went wrong.'} You can plan it from the guild’s card.`,
        );
      }
    }
    goBack();
  };

  return (
    <Screen
      scroll
      header={<NavBar onClose={() => goBack()} />}
      footer={
        <Button
          title={withMeetup ? 'Start guild and meetup' : 'Start guild'}
          icon="people"
          size="lg"
          onPress={submit}
          disabled={!valid || busy}
          loading={busy}
        />
      }
    >
      <FormIntro
        title="Start a guild"
        body="A local crew that meets up to practise one skill. You’ll be its founder, and only you can schedule its meetups."
      />
      <Field label="Guild name" value={name} onChangeText={setName} maxLength={60} placeholder="e.g. Eastside Pottery Night" />
      <FormLabel>Skill</FormLabel>
      <SkillPicker value={skillId} onChange={setPickedSkillId} />
      <Field label="City (optional)" value={city} onChangeText={setCity} maxLength={60} placeholder="e.g. Melbourne" />
      <Field
        label="Usual spot (optional)"
        value={place}
        onChangeText={setPlace}
        maxLength={120}
        placeholder="e.g. Fitzroy community hall"
      />
      <Field
        label="About (optional)"
        value={description}
        onChangeText={setDescription}
        maxLength={300}
        multiline
        placeholder="Who it’s for and what to bring."
      />

      <Card style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.rowTitle, { color: colors.ink }]}>Plan the first meetup</Text>
          <Text style={[styles.rowSub, { color: colors.muted }]}>A guild with a date on it is easier to join.</Text>
        </View>
        <Switch
          value={withMeetup}
          onValueChange={setWithMeetup}
          trackColor={{ true: colors.good, false: colors.surface3 }}
          accessibilityLabel="Plan the first meetup"
        />
      </Card>
      {withMeetup ? (
        <View style={{ marginTop: 14 }}>
          <WhenPicker value={when} onChange={setWhen} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  rowTitle: { fontFamily: fonts.bodyBold, fontSize: 15 },
  rowSub: { fontFamily: fonts.body, fontSize: 13, marginTop: 2 },
});
