import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { Button } from '@/src/components/Button';
import { Field } from '@/src/components/Field';
import { NavBar } from '@/src/components/Header';
import { Screen } from '@/src/components/Screen';
import { FormIntro, FormLabel, SkillPicker, useDefaultSkillId } from '@/src/features/explore/CreateForm';
import { ROOM_MAX_HOURS } from '@/src/features/explore/api';
import { useOpenRoom } from '@/src/features/explore/hooks';
import { useSkills } from '@/src/features/skills/hooks';
import { goBack } from '@/src/lib/navigation';
import { useUiStore } from '@/src/stores/ui';

export default function OpenRoomScreen() {
  const params = useLocalSearchParams<{ skillId?: string }>();
  const fallbackSkillId = useDefaultSkillId(params.skillId);
  const [pickedSkillId, setPickedSkillId] = useState<string | null>(null);
  const skillId = pickedSkillId ?? fallbackSkillId;
  const skill = useSkills().data?.find((s) => s.id === skillId);
  const [title, setTitle] = useState('');
  const joinRoom = useUiStore((s) => s.joinRoom);
  const open = useOpenRoom();

  const valid = Boolean(skillId) && title.trim().length >= 3;

  const submit = () => {
    if (!skillId) return;
    open.mutate(
      { skillId, title: title.trim() },
      {
        onSuccess: (roomId) => {
          joinRoom(roomId);
          goBack();
        },
        onError: (e) => Alert.alert('Could not open the room', e instanceof Error ? e.message : 'Try again.'),
      },
    );
  };

  return (
    <Screen
      scroll
      header={<NavBar onClose={() => goBack()} />}
      footer={
        <Button title="Open room" icon="video" size="lg" onPress={submit} disabled={!valid || open.isPending} loading={open.isPending} />
      }
    >
      <FormIntro
        title="Open a room"
        body={`Practise alongside whoever drops in. Cameras face the work, mics off. The room stays live until you end it, or for ${ROOM_MAX_HOURS} hours.`}
      />
      <FormLabel>Skill</FormLabel>
      <SkillPicker value={skillId} onChange={setPickedSkillId} />
      <Field
        label="Room name"
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={skill ? `e.g. Quiet ${skill.lower_name} hour` : 'e.g. Quiet practice hour'}
        hint="At least 3 characters."
      />
    </Screen>
  );
}
