import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import { Button } from '@/src/components/Button';
import { Chip } from '@/src/components/Chip';
import { EmptyState } from '@/src/components/EmptyState';
import { Field } from '@/src/components/Field';
import { NavBar } from '@/src/components/Header';
import { IconButton } from '@/src/components/IconButton';
import { Screen } from '@/src/components/Screen';
import { Sheet } from '@/src/components/Sheet';
import { SkillPhoto } from '@/src/components/SkillPhoto';
import { usePostMediaUrl } from '@/src/features/media/public';
import type { SavedPractice } from '@/src/features/posts/api';
import { useSavedPractice, useSetCollection, useToggleSave } from '@/src/features/posts/hooks';
import { goBack } from '@/src/lib/navigation';
import { useSessionStore } from '@/src/stores/session';
import { GUTTER, typography, useTheme } from '@/src/theme';

export default function SavedScreen() {
  const { colors } = useTheme();
  const { data, isLoading, isError, isRefetching, refetch } = useSavedPractice();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState<SavedPractice | null>(null);
  const [name, setName] = useState('');
  const move = useSetCollection();
  const collections = useMemo(() => (
    [...new Set((data ?? []).flatMap((item) => item.collection ? [item.collection] : []))].sort()
  ), [data]);
  const selected = filter && collections.includes(filter) ? filter : null;
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (data ?? []).filter((item) =>
      (!selected || item.collection === selected) &&
      (!term || [item.skillName, item.nodeName, item.label, item.authorName, `@${item.authorHandle}`,
        item.note, item.collection, item.kind === 'larp_check' ? 'Larp Check' : '']
        .join(' ').toLowerCase().includes(term)),
    );
  }, [data, query, selected]);

  function assign(collection: string | null) {
    if (!editing || move.isPending) return;
    const existing = collections.find((c) => c.toLowerCase() === collection?.toLowerCase());
    move.mutate({ post: editing, name: existing ?? collection }, {
      onSuccess: () => {
        setEditing(null);
        setFilter(null);
      },
    });
  }

  return (
    <Screen padded={false} header={<NavBar title="Saved practice" onBack={goBack} />}>
      {data?.length ? (
        <View style={styles.filters}>
          <TextInput
            placeholder="Search skills, notes or people"
            accessibilityLabel="Search saved practice"
            placeholderTextColor={colors.muted}
            style={[styles.search, { color: colors.ink, backgroundColor: colors.surface2 }]}
            value={query}
            onChangeText={setQuery}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label={`All saved · ${data.length}`} selected={!selected} onPress={() => setFilter(null)} />
            {collections.map((c) => (
              <Chip key={c} label={c} selected={selected === c} onPress={() => setFilter(c)} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <FlatList
        data={results}
        keyExtractor={(item) => `${item.kind}:${item.id}`}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshing={isRefetching}
        onRefresh={() => void refetch()}
        renderItem={({ item }) => (
          <SavedCard item={item} onOrganise={() => { setName(''); setEditing(item); }} />
        )}
        ListEmptyComponent={
          isLoading ? <ActivityIndicator color={colors.accent} /> :
          isError ? (
            <EmptyState icon="bookmark" title="Couldn’t load your library"
              action={<Button title="Try again" onPress={() => void refetch()} />} />
          ) : data?.length ? (
            <EmptyState icon="bookmark" title="No matching saves"
              action={<Button title="Clear filters" onPress={() => { setQuery(''); setFilter(null); }} />} />
          ) : (
            <EmptyState icon="bookmark" title="Save ideas for your next session"
              body="Tap the bookmark on a session or Larp Check to keep it here. Only you can see your collections."
              action={<Button title="Browse posts" onPress={() => router.navigate('/(tabs)')} />} />
          )
        }
      />
      <Sheet title="Organise save" visible={!!editing} onClose={() => setEditing(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheet}>
            <Field label="New collection" placeholder="Piano drills" value={name} onChangeText={setName}
              maxLength={40} onSubmitEditing={() => name.trim() && assign(name.trim())} />
            <Button title="Save to collection" disabled={!name.trim()} loading={move.isPending}
              onPress={() => assign(name.trim())} />
            {collections.map((c) => (
              <Pressable key={c} accessibilityRole="button" disabled={move.isPending}
                accessibilityState={{ selected: editing?.collection === c }}
                style={styles.choice} onPress={() => assign(c)}>
                <Text style={[typography.headline, { color: editing?.collection === c ? colors.accentStrong : colors.ink }]}>
                  {editing?.collection === c ? '✓  ' : ''}{c}
                </Text>
              </Pressable>
            ))}
            {editing?.collection ? (
              <Button title="Remove from collection" variant="ghost" disabled={move.isPending} onPress={() => assign(null)} />
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </Sheet>
    </Screen>
  );
}

function SavedCard({ item, onOrganise }: { item: SavedPractice; onOrganise: () => void }) {
  const { colors } = useTheme();
  const image = usePostMediaUrl(item.media.find((m) => m.kind === 'image'));
  const toggle = useToggleSave();
  const hasSession = useSessionStore((s) => !!s.active);
  const identity = { id: item.id, kind: item.kind };
  const description = item.note || item.label || item.nodeName;
  const author = item.authorHandle ? `@${item.authorHandle}` : item.authorName;
  return (
    <View style={[styles.card, { borderColor: colors.line, backgroundColor: colors.surface }]}>
      <View style={styles.row}>
        <Pressable style={styles.preview} accessibilityRole="button"
          accessibilityLabel={`Open ${item.skillName} by ${author}`}
          onPress={() => router.push({ pathname: '/post/[id]', params: identity })}>
          {image ? <Image source={{ uri: image }} style={styles.photo} /> : (
            <SkillPhoto skill={{ name: item.skillName, slug: item.skillSlug, category: item.skillCategory }}
              seed={item.id} style={styles.photo} />
          )}
          <View style={styles.text}>
            <Text style={[typography.title3, { color: colors.ink }]} numberOfLines={1}>{item.skillName}</Text>
            <Text style={[typography.caption, { color: colors.muted }]} numberOfLines={1}>
              {item.kind === 'larp_check' ? 'Larp Check' : `${item.minutes} min`} · {author}
            </Text>
            {description ? (
              <Text style={[typography.callout, { color: colors.ink }]} numberOfLines={2}>{description}</Text>
            ) : null}
          </View>
        </Pressable>
        <IconButton name="bookmark" filled size={20} disabled={toggle.isPending}
          accessibilityLabel={`Unsave ${item.skillName} by ${author}`}
          onPress={() => Alert.alert('Remove from saved practice?', 'The original post won’t be deleted.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: () => toggle.mutate({ post: item, on: true }) },
          ])} />
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={onOrganise} style={styles.organise}
          accessibilityLabel={item.collection ? `Change collection: ${item.collection}` : `Organise ${item.skillName} by ${author}`}>
          <Text numberOfLines={1} style={[typography.subhead, { color: colors.accentStrong }]}>
            {item.collection || '+ Collection'}
          </Text>
        </Pressable>
        <Button title={hasSession ? 'Return to session' : 'Practise this'} size="sm" icon="play"
          onPress={() => router.push(hasSession ? '/session/new' : {
            pathname: '/session/new', params: { savedId: item.id, savedKind: item.kind },
          })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: 12, paddingVertical: 10 },
  search: { ...typography.body, marginHorizontal: GUTTER, paddingHorizontal: 14, height: 44, borderRadius: 14 },
  chips: { paddingHorizontal: GUTTER, gap: 8 },
  list: { paddingHorizontal: GUTTER, paddingVertical: 10, gap: 12 },
  card: { padding: 12, borderRadius: 20, borderWidth: 1, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  preview: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 12 },
  photo: { width: 76, height: 86, borderRadius: 12, overflow: 'hidden' },
  text: { flex: 1, gap: 3 },
  actions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  organise: { flex: 1, paddingVertical: 10 },
  sheet: { gap: 6, paddingVertical: 10 },
  choice: { paddingVertical: 12, paddingHorizontal: 6 },
});
