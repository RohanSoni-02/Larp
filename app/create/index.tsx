import { router, useLocalSearchParams } from 'expo-router';

import { NavBar } from '@/src/components/Header';
import { ListGroup, ListRow } from '@/src/components/ListRow';
import { Screen } from '@/src/components/Screen';
import { FormIntro } from '@/src/features/explore/CreateForm';
import { goBack } from '@/src/lib/navigation';

type CreateRoute = '/create/room' | '/create/guild' | '/create/quest' | '/create/standard';

export default function CreateMenuScreen() {
  const { skillId } = useLocalSearchParams<{ skillId?: string }>();
  // Replace, so closing the form returns to the Arena rather than this menu.
  const go = (pathname: CreateRoute) => router.replace({ pathname, params: skillId ? { skillId } : {} });

  return (
    <Screen scroll header={<NavBar onClose={() => goBack()} />}>
      <FormIntro
        title="Start something"
        body="Everything in the Arena is made by members. Whatever you start here shows up for everyone."
      />
      <ListGroup>
        <ListRow icon="video" title="Open a room" subtitle="Practise live while others drop in" onPress={() => go('/create/room')} />
        <ListRow icon="people" title="Start a guild" subtitle="A local crew that meets up to practise" onPress={() => go('/create/guild')} />
        <ListRow icon="flag" title="Set a quest" subtitle="A one-week challenge anyone can join" onPress={() => go('/create/quest')} />
        <ListRow icon="medal" title="Set a standard" subtitle="A fixed bar people measure themselves against" onPress={() => go('/create/standard')} />
      </ListGroup>
    </Screen>
  );
}
