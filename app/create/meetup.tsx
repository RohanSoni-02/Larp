import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Button } from '@/src/components/Button';
import { Field } from '@/src/components/Field';
import { NavBar } from '@/src/components/Header';
import { Screen } from '@/src/components/Screen';
import { defaultMeetupTime, FormIntro, FormLabel, WhenPicker } from '@/src/features/explore/CreateForm';
import { useScheduleMeetup } from '@/src/features/explore/hooks';
import { goBack } from '@/src/lib/navigation';
import { useNow } from '@/src/lib/useNow';

export default function PlanMeetupScreen() {
  const params = useLocalSearchParams<{ guildId: string; name?: string; place?: string }>();
  const [when, setWhen] = useState(defaultMeetupTime);
  const [place, setPlace] = useState('');
  const [title, setTitle] = useState('');
  const schedule = useScheduleMeetup();
  const now = useNow(30_000);

  const valid = Boolean(params.guildId) && when.getTime() > now;

  const submit = () =>
    schedule.mutate(
      { guildId: params.guildId, startsAt: when, place: place.trim(), title: title.trim() },
      {
        onSuccess: () => goBack(),
        onError: (e) => Alert.alert('Could not schedule the meetup', e instanceof Error ? e.message : 'Try again.'),
      },
    );

  return (
    <Screen
      scroll
      header={<NavBar onClose={() => goBack()} />}
      footer={
        <Button
          title="Schedule meetup"
          icon="calendar"
          size="lg"
          onPress={submit}
          disabled={!valid || schedule.isPending}
          loading={schedule.isPending}
        />
      }
    >
      <FormIntro
        kicker={params.name?.toUpperCase()}
        title="Plan a meetup"
        body="It shows in the Arena for everyone, and members can say they’re going. You’re down as going already."
      />
      <FormLabel>When</FormLabel>
      <WhenPicker value={when} onChange={setWhen} />
      <View style={{ marginTop: 20 }}>
        <Field
          label="Where (optional)"
          value={place}
          onChangeText={setPlace}
          maxLength={120}
          placeholder={params.place || 'e.g. Fitzroy community hall'}
          hint={params.place ? 'Leave blank to meet at the guild’s usual spot.' : undefined}
        />
        <Field
          label="Title (optional)"
          value={title}
          onChangeText={setTitle}
          maxLength={80}
          placeholder={params.name ? `Defaults to “${params.name}”` : 'e.g. Saturday wheel session'}
        />
      </View>
    </Screen>
  );
}
