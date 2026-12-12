import * as Notifications from 'expo-notifications';
import { router, useLocalSearchParams } from 'expo-router';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { Button } from '@/src/components/Button';
import { Chip } from '@/src/components/Chip';
import { EmptyState } from '@/src/components/EmptyState';
import { NavAction, NavBar } from '@/src/components/Header';
import { Icon } from '@/src/components/Icon';
import { Screen } from '@/src/components/Screen';
import { SkillPhoto } from '@/src/components/SkillPhoto';
import { ProgressBar } from '@/src/components/ProgressBar';
import { useSession } from '@/src/features/auth/SessionProvider';
import { useLogStandardAttempt, useStandards } from '@/src/features/explore/hooks';
import type { SavedPractice } from '@/src/features/posts/api';
import { useSavedPractice } from '@/src/features/posts/hooks';
import { saveActiveSession } from '@/src/features/session/api';
import { ContinuePractice } from '@/src/features/session/ContinuePractice';
import { useLastPractice } from '@/src/features/session/lastPractice';
import { pickProofFromLibrary, type Proof } from '@/src/features/session/proof';
import { blockAt, planMinutes, practicePlan, PRESET_PLANS, type SessionPlan } from '@/src/features/templates/blocks';
import { useMyTemplates } from '@/src/features/templates/hooks';
import { useMyPortfolio, useSkillTree } from '@/src/features/trees/hooks';
import { nextPracticeNode } from '@/src/features/trees/next';
import { useUsableSkills } from '@/src/features/skills/hooks';
import { formatClock } from '@/src/lib/format';
import { queryClient } from '@/src/lib/queryClient';
import { goBack } from '@/src/lib/navigation';
import { elapsedSec, useSessionStore } from '@/src/stores/session';
import { fonts, GUTTER, typography, useTheme } from '@/src/theme';

export default function NewSessionScreen() {
  const { savedId, savedKind } = useLocalSearchParams<{ savedId?: string; savedKind?: string }>();
  if (savedId) return <SavedSetup id={savedId} kind={savedKind} />;
  return <SessionEditor />;
}

function SavedSetup({ id, kind }: { id: string; kind?: string }) {
  const { data, isLoading, isError, refetch } = useSavedPractice();
  const source = data?.find((item) => item.id === id && item.kind === kind);
  // Removing a bookmark while reviewing the original shouldn't close the timer.
  const hasSession = useSessionStore((s) => !!s.active);
  if (source || hasSession) return <SessionEditor source={source} />;
  return (
    <Screen header={<NavBar title="Saved practice" onBack={goBack} />}>
      {isLoading ? <ActivityIndicator /> : (
        <EmptyState icon="bookmark" title={isError ? 'Couldn’t load this save' : 'This save is no longer available'}
          action={isError ? <Button title="Try again" onPress={() => void refetch()} /> : undefined} />
      )}
    </Screen>
  );
}

function SessionEditor({ source }: { source?: SavedPractice }) {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    skillId?: string;
    nodeId?: string;
    label?: string;
    roomId?: string;
    standardId?: string;
  }>();
  const { session } = useSession();
  const meId = session?.user?.id;
  const { width } = useWindowDimensions();
  const [draftSkill, setDraftSkill] = useState<string | null>(source?.skillId ?? null);
  // Undefined means the suggested focus is untouched; null is an explicit free practice choice.
  const [draftNode, setDraftNode] = useState<string | null>();
  const [draftNote, setDraftNote] = useState('');

  const { data: portfolio, isLoading: loadingPortfolio } = useMyPortfolio();
  const { data: catalog, isLoading: loadingCatalog } = useUsableSkills();
  const skills = useMemo(() => {
    if (loadingPortfolio) return [];
    const choices = portfolio?.length ? portfolio.map((us) => us.skills).filter(Boolean) : (catalog ?? []);
    const extra = source && catalog?.find((s) => s.id === source.skillId);
    return extra && !choices.some((s) => s.id === extra.id) ? [extra, ...choices] : choices;
  }, [loadingPortfolio, portfolio, catalog, source]);

  const store = useSessionStore();
  const active = store.active;
  const [saving, setSaving] = useState(false);
  const [, force] = useState(0);
  useEffect(() => {
    if (!active?.runningSince) return;
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active?.runningSince]);

  // Start (or adopt) a session from route params.
  useEffect(() => {
    if (source) return;
    if (!active && params.skillId) {
      store.begin({
        skillId: params.skillId,
        nodeId: params.nodeId ?? null,
        label: params.label ?? '',
        roomId: params.roomId ?? null,
        standardId: params.standardId ?? null,
      });
    } else if (active && params.standardId && params.skillId === active.skillId && !active.standardId) {
      store.setStandard(params.standardId);
    } else if (
      active &&
      params.skillId &&
      (params.skillId !== active.skillId ||
        (params.nodeId ?? null) !== active.nodeId ||
        (params.roomId ?? null) !== active.roomId ||
        (params.standardId ?? null) !== (active.standardId ?? null))
    ) {
      const target = {
        skillId: params.skillId,
        nodeId: params.nodeId ?? null,
        label: params.label ?? '',
        roomId: params.roomId ?? null,
        standardId: params.standardId ?? null,
      };
      Alert.alert(
        'A session is already running',
        'Switch it over to what you just picked? Your time, note and proof carry over.',
        [
          { text: 'Keep current', style: 'cancel' },
          { text: 'Switch', onPress: () => store.retarget(target) },
        ],
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: last } = useLastPractice(active || params.skillId || source ? undefined : meId, draftSkill);
  const recentSkill = skills.find((s) => s.id === last?.skill_id);
  const skillId = active?.skillId ?? draftSkill ?? params.skillId ?? recentSkill?.id ?? skills[0]?.id ?? null;
  const { data: tree, isLoading: loadingTree } = useSkillTree(skillId ?? undefined);
  const saved = source?.skillId === skillId ? source : undefined;
  const selectableNodes = useMemo(
    () =>
      (tree?.branches ?? [])
        .flatMap((b) => b.nodes.map((n) => ({ ...n, branchName: b.name })))
        .filter((n) => n.state === 'available' || n.state === 'in_progress'),
    [tree],
  );
  const suggestedNode = saved && (selectableNodes.find((n) => n.id === saved.nodeId) ?? nextPracticeNode(tree));
  const nodeId = active ? active.nodeId : draftNode === undefined ? suggestedNode?.id : draftNode;
  const selectedNode = selectableNodes.find((n) => n.id === nodeId);
  const selectNode = active ? store.setNode : (id: string | null) => {
    setDraftSkill(skillId);
    setDraftNode(id);
  };

  const running = Boolean(active?.runningSince);
  const elapsed = elapsedSec(active);
  const skill = skills.find((s) => s.id === skillId) ?? catalog?.find((s) => s.id === skillId) ?? tree?.skill;
  const clockSize = Math.min(92, (width - 68) / (elapsed >= 3600 ? 4.3 : 2.8));

  function chooseSkill(id: string) {
    if (!active) {
      setDraftSkill(id);
      if (id !== skillId) {
        setDraftNode(undefined);
        if (savedPlan && pendingPlan === savedPlan) setPendingPlan(null);
      }
    } else if (id !== skillId) {
      Alert.alert(
        'Switch skills?',
        'Your time, plan, note and proof will move to the new skill. Any node, room or standard will be cleared.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Switch', onPress: () => store.setSkill(id) },
        ],
      );
    }
  }

  const { data: standards } = useStandards();
  const standard = active?.standardId ? (standards?.find((s) => s.id === active.standardId) ?? null) : null;
  const standardRung = active?.standardRung ?? null;
  const logAttempt = useLogStandardAttempt();

  const { data: savedTemplates } = useMyTemplates();
  const [savedPlan] = useState(() => source ? practicePlan(source.minutes || 15) : null);
  const [pendingPlan, setPendingPlan] = useState<SessionPlan | null>(savedPlan);
  const plan = active ? (active.plan ?? null) : pendingPlan;
  const timedPlan = saved ? savedPlan : plan?.name === 'Timed practice' ? plan : null;
  const position = plan ? blockAt(plan, elapsed) : null;

  const requestAlerts = (next: SessionPlan | null) => {
    if (next && Platform.OS !== 'web') void Notifications.requestPermissionsAsync().catch(() => undefined);
  };
  const choosePlan = (next: SessionPlan | null) => {
    if (active) {
      requestAlerts(next);
      store.setPlan(next);
    } else {
      setDraftSkill(skillId);
      setPendingPlan(next);
    }
  };

  const begin = (targetPlan: SessionPlan | null, targetNode?: string | null) => {
    if (!skillId || useSessionStore.getState().active) return;
    requestAlerts(targetPlan);
    store.begin({ skillId, plan: targetPlan, note: draftNote, nodeId: targetNode });
  };

  const uploadProof = async () => {
    const proof = await pickProofFromLibrary();
    if (proof) store.setMedia(proof);
  };

  const save = async () => {
    if (!active || !meId || elapsed < 60 || saving) return;
    setSaving(true);
    try {
      const result = await saveActiveSession(meId, active);
      let attemptError: string | null = null;
      if (active.standardId && active.standardRung != null) {
        try {
          await logAttempt.mutateAsync({
            standardId: active.standardId,
            sessionId: result.session_id,
            rung: active.standardRung,
          });
        } catch (e) {
          attemptError = e instanceof Error ? e.message : 'Something went wrong.';
        }
      }
      store.discard();
      // A save moves the feed, trees, XP, streak and boards at once.
      void queryClient.invalidateQueries();
      router.replace({
        pathname: '/session/celebration',
        params: { result: JSON.stringify({ ...result, skillName: skill?.name ?? '' }) },
      });
      if (attemptError) Alert.alert('Session saved, attempt not posted', attemptError);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Something went wrong.');
      setSaving(false);
    }
  };

  return (
    <Screen
      scroll
      header={
        <NavBar
          title={active ? 'Practice session' : 'New session'}
          onClose={active ? undefined : goBack}
          onBack={active && !saving ? goBack : undefined}
          right={
            active ? (
              <NavAction
                label="Discard"
                tone="bad"
                disabled={saving}
                onPress={() =>
                  Alert.alert('Discard session?', 'You’ll lose your time, note and attached proof.', [
                    { text: 'Keep session', style: 'cancel' },
                    {
                      text: 'Discard',
                      style: 'destructive',
                      onPress: () => {
                        store.discard();
                        goBack();
                      },
                    },
                  ])
                }
              />
            ) : null
          }
        />
      }
      footer={
        active ? (
          <View style={styles.controls}>
            <Button
              title={running ? 'Pause' : 'Resume'}
              icon={running ? 'pause' : 'play'}
              variant={running ? 'secondary' : 'primary'}
              onPress={store.toggle}
              disabled={saving}
              style={styles.control}
            />
            <Button
              title={saving ? 'Saving…' : 'Save session'}
              variant={running ? 'primary' : 'secondary'}
              onPress={save}
              disabled={elapsed < 60 || saving}
              loading={saving}
              style={styles.control}
            />
          </View>
        ) : (
          <Button
            title="Start session"
            icon="play"
            size="lg"
            onPress={() => begin(pendingPlan, selectedNode?.id)}
            disabled={!skillId || (!!draftNode && !selectedNode) ||
              (!!saved && (loadingTree || !skills.some((s) => s.id === skillId)))}
          />
        )
      }
    >
      <View pointerEvents={saving ? 'none' : 'auto'}>
        <View style={[styles.timerCard, { backgroundColor: colors.night }]}>
          {skill ? <SkillPhoto skill={skill} seed={skill.id} style={StyleSheet.absoluteFill} /> : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10, 9, 32, 0.65)' }]} />
          <Text style={[typography.title2, { color: colors.nightInk, textAlign: 'center' }]}>
            {skill?.name ?? (loadingPortfolio || loadingCatalog ? 'Loading skills…' : 'Practice')}
          </Text>
          <Text
            accessibilityRole="timer"
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.1}
            style={[styles.clock, { fontSize: clockSize, lineHeight: clockSize * 1.12 }]}
          >
            {formatClock(elapsed)}
          </Text>
          <Text style={styles.clockHint}>
            {active ? (running ? 'Practising' : 'Paused') : 'Ready when you are'}
            {active && elapsed < 60 ? ` · ${Math.ceil(60 - elapsed)}s to unlock save` : ''}
          </Text>
          {plan && position ? (
            <>
              <View style={styles.blocks}>
                {plan.blocks.map((b, i) => (
                  <View key={`${b.label}-${i}`} style={{ flex: b.minutes }}>
                    <ProgressBar
                      progress={i < position.index || position.done ? 1 : i === position.index ? position.progress : 0}
                      height={5}
                      trackColor="rgba(255,255,255,0.34)"
                      color="#FFFFFF"
                    />
                  </View>
                ))}
              </View>
              <Text style={styles.clockHint}>
                {position.done
                  ? `${plan.name} complete`
                  : `${position.block.label} · ${formatClock(position.remainingSec)} left`}
              </Text>
            </>
          ) : null}
        </View>
        {active?.label ? <Text style={[styles.label, { color: colors.muted }]}>{active.label}</Text> : null}
        {saved ? (
          <Pressable accessibilityRole="button" style={[styles.reference, { backgroundColor: colors.accentSoft }]}
            onPress={() => router.push({ pathname: '/post/[id]', params: { id: saved.id, kind: saved.kind } })}>
            <Text style={[typography.subhead, { color: colors.accentStrong }]}>
              View saved {saved.kind === 'session' ? 'session' : 'Larp Check'} · {saved.authorName}
            </Text>
            {saved.note || saved.nodeName || saved.label ? (
              <Text style={[typography.callout, { color: colors.ink }]} numberOfLines={3}>
                {saved.note || saved.nodeName || saved.label}
              </Text>
            ) : null}
            {!loadingPortfolio && !loadingCatalog && !skills.some((s) => s.id === skillId) ? (
              <Text style={[typography.callout, { color: colors.muted }]}>This skill is unavailable. Choose another below.</Text>
            ) : null}
          </Pressable>
        ) : null}
        {active ? (
          <View style={styles.timerExtras}>
            <Button
              title="Focus mode"
              icon="headphones"
              variant="secondary"
              size="sm"
              onPress={() => router.push('/session/focus')}
              accessibilityLabel="Open full-screen focus mode"
            />
            {__DEV__ ? <Button title="+10 min (demo)" variant="ghost" size="sm" onPress={store.addTenMinutes} /> : null}
          </View>
        ) : null}

        {/* Skill picker */}
        <Text style={[styles.sectionLabel, { color: colors.ink }]}>Skill</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={styles.chipContent}
        >
          {skills.map((s) => (
            <Chip
              key={s!.id}
              label={s!.name}
              selected={s!.id === skillId}
              color={s!.color}
              onPress={() => chooseSkill(s!.id)}
            />
          ))}
          {!active ? (
            <Chip label="Add a skill" icon="plus" selected={false} onPress={() => router.push('/skills/add')} />
          ) : null}
        </ScrollView>

        {!active && !source && last && last.skill_id === skillId && tree && !pendingPlan && !draftNode ? (
          <ContinuePractice last={last} tree={tree}
            onStart={(minutes, id) => begin(practicePlan(minutes), id)} />
        ) : null}

        {/* Plan / template */}
        <View style={styles.planHead}>
          <Text style={[styles.sectionLabel, { color: colors.ink, marginTop: 0 }]}>Session plan</Text>
          <Pressable onPress={() => router.push('/session/template')} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.link, { color: colors.accentStrong }]}>New template</Text>
          </Pressable>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={styles.chipContent}
        >
          <Chip label="Free timer" selected={!plan} onPress={() => choosePlan(null)} />
          {timedPlan ? (
            <Chip label={`${timedPlan.name} · ${planMinutes(timedPlan)}m`}
              selected={plan === timedPlan} onPress={() => choosePlan(timedPlan)} />
          ) : null}
          {[...PRESET_PLANS, ...(savedTemplates ?? [])].map((p) => (
            <Chip
              key={'id' in p ? String(p.id) : p.name}
              label={`${p.name} · ${planMinutes(p)}m`}
              selected={plan?.name === p.name}
              onPress={() => choosePlan({ name: p.name, blocks: p.blocks })}
            />
          ))}
        </ScrollView>

        {plan ? (
          <Text style={[styles.label, { color: colors.muted }]}>
            {plan.blocks.map((b) => `${b.label} ${b.minutes}m`).join('  ·  ')}
          </Text>
        ) : null}

        {/* Node picker */}
        {selectableNodes.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: colors.ink }]}>Practice focus</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chips}
              contentContainerStyle={styles.chipContent}
            >
              <Chip label="Free practice" selected={!nodeId} onPress={() => selectNode(null)} />
              {selectableNodes.map((n) => (
                <Chip
                  key={n.id}
                  label={`${n.name} · ${n.sessionsLogged}/${n.sessionsToLand}`}
                  selected={nodeId === n.id}
                  onPress={() => selectNode(n.id)}
                />
              ))}
            </ScrollView>
            {active && selectedNode ? (
              <Pressable
                style={[styles.landedRow, { backgroundColor: active?.landed ? colors.goldSoft : colors.surface2 }]}
                onPress={() => store.setLanded(!active?.landed)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: Boolean(active?.landed) }}
              >
                <View
                  style={[
                    styles.checkbox,
                    { borderColor: colors.subtle },
                    active?.landed && { backgroundColor: colors.gold, borderColor: colors.gold },
                  ]}
                >
                  {active?.landed ? <Icon name="check" size={14} color="#1B1505" /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.landedTitle, { color: colors.ink }]}>I landed it</Text>
                  <Text style={[styles.landedSub, { color: colors.muted }]}>
                    “{selectedNode.name}” is done. Gold stamp on your tree.
                    {selectedNode.requiresVideo ? ' This node asks for video proof.' : ''}
                  </Text>
                </View>
              </Pressable>
            ) : null}
          </>
        ) : null}

        {/* Standard attempt */}
        {standard ? (
          <>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>Which rung did you reach?</Text>
            <Text style={[styles.label, { color: colors.muted }]}>
              {standard.title}. It goes on the standard’s board when you save.
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chips}
              contentContainerStyle={styles.chipContent}
            >
              <Chip label="Didn’t reach one" selected={standardRung === null} onPress={() => store.setStandardRung(null)} />
              {standard.ladder.map((rung, i) => (
                <Chip
                  key={`${i}-${rung}`}
                  label={`${i + 1}. ${rung}`}
                  selected={standardRung === i}
                  onPress={() => store.setStandardRung(i)}
                />
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* Note + photo */}
        <Text style={[styles.sectionLabel, { color: colors.ink }]}>Session note</Text>
        <TextInput
          value={active?.note ?? draftNote}
          onChangeText={active ? store.setNote : (text) => { setDraftSkill(skillId); setDraftNote(text); }}
          editable={!saving}
          placeholder={active ? 'What clicked? What needs another try?' : 'What do you want to work on?'}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          multiline
          maxLength={500}
          accessibilityLabel="Session note"
          style={[styles.note, { backgroundColor: colors.surface2, borderColor: colors.surface2, color: colors.ink }]}
        />
        {active ? (
          <View style={styles.mediaRow}>
            <Button
              title={Platform.OS === 'web' ? 'Take photo' : 'Take photo or clip'}
              icon="camera"
              variant="secondary"
              size="sm"
              onPress={() => router.push('/session/capture')}
              disabled={!active}
            />
            <Button title="Upload" icon="photo" variant="secondary" size="sm" onPress={uploadProof} disabled={!active} />
            {active?.localMedia ? (
              <View style={styles.mediaPreviewWrap}>
                <ProofThumb key={active.localMedia.uri} media={active.localMedia} />
                <Pressable onPress={() => store.setMedia(null)} accessibilityLabel="Remove proof" style={styles.mediaRemove}>
                  <Icon name="close" size={12} color="#fff" />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.label, { color: colors.muted }]}>Add photo or video proof once you start.</Text>
        )}
      </View>
    </Screen>
  );
}

function ProofThumb({ media }: { media: Proof }) {
  const { colors } = useTheme();
  const [frame, setFrame] = useState<string | null>(null);
  useEffect(() => {
    if (media.kind !== 'video' || Platform.OS === 'web') return;
    let live = true;
    VideoThumbnails.getThumbnailAsync(media.uri, { time: 0 }).then(
      (thumb) => live && setFrame(thumb.uri),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [media.kind, media.uri]);

  if (media.kind === 'image') {
    return <Image source={{ uri: media.uri }} style={styles.mediaPreview} accessibilityLabel="Proof photo" />;
  }
  return (
    <View
      style={[styles.mediaPreview, styles.videoPreview, { backgroundColor: colors.surface2 }]}
      accessibilityLabel="Proof clip"
    >
      {frame ? <Image source={{ uri: frame }} style={StyleSheet.absoluteFill} /> : null}
      <Icon name="play" size={frame ? 14 : 18} color={frame ? '#fff' : colors.ink} />
      {media.durationMs ? <Text style={styles.mediaDuration}>{formatClock(media.durationMs / 1000)}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  reference: { marginTop: 12, padding: 14, borderRadius: 16, gap: 5 },
  label: { ...typography.callout, marginTop: 8 },
  chips: { marginTop: 10, marginHorizontal: -GUTTER, flexGrow: 0 },
  chipContent: { gap: 8, paddingHorizontal: GUTTER },
  timerCard: { alignItems: 'center', padding: 20, borderRadius: 26, overflow: 'hidden' },
  planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 },
  link: { fontFamily: fonts.bodyBold, fontSize: 13.5 },
  blocks: { flexDirection: 'row', gap: 6, alignSelf: 'stretch', marginTop: 16 },
  clock: { fontFamily: fonts.numHeavy, fontVariant: ['tabular-nums'], color: '#FFFFFF' },
  clockHint: { ...typography.headline, marginTop: 6, color: '#FFFFFF', textAlign: 'center' },
  controls: { flexDirection: 'row', gap: 8 },
  control: { flex: 1, paddingHorizontal: 6 },
  timerExtras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  sectionLabel: { ...typography.title3, marginTop: 18 },
  landedRow: { flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 16, padding: 14, marginTop: 12 },
  checkbox: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  landedTitle: { fontFamily: fonts.bodyBold, fontSize: 15 },
  landedSub: { fontFamily: fonts.body, fontSize: 13, marginTop: 2, lineHeight: 18 },
  note: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    minHeight: 84,
    marginTop: 10,
    fontFamily: fonts.body,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  mediaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 12 },
  mediaPreviewWrap: { position: 'relative' },
  mediaPreview: { width: 56, height: 56, borderRadius: 10 },
  videoPreview: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mediaDuration: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    paddingHorizontal: 4,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.6)',
    color: '#fff',
    fontFamily: fonts.bodyBold,
    fontSize: 9.5,
    fontVariant: ['tabular-nums'],
  },
  mediaRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
