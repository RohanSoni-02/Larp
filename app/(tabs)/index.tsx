import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/Avatar';
import { Button } from '@/src/components/Button';
import { EmptyState } from '@/src/components/EmptyState';
import { TopBar } from '@/src/components/Header';
import { Icon } from '@/src/components/Icon';
import { IconButton } from '@/src/components/IconButton';
import { LiveDot } from '@/src/components/LiveDot';
import { PostCard } from '@/src/components/PostCard';
import { PressableScale } from '@/src/components/PressableScale';
import { Scrim } from '@/src/components/Scrim';
import { Screen } from '@/src/components/Screen';
import { Seg } from '@/src/components/Seg';
import { SkillPhoto } from '@/src/components/SkillPhoto';
import { PostSkeleton, Skeleton } from '@/src/components/Skeleton';
import { Wordmark } from '@/src/components/Wordmark';
import { useUnreadCount } from '@/src/features/activity/hooks';
import { useSession } from '@/src/features/auth/SessionProvider';
import { useMyCheck, useTodayWindow } from '@/src/features/larpcheck/hooks';
import { usePostMediaUrl } from '@/src/features/media/public';
import { useUnreadConversationCount } from '@/src/features/messages/hooks';
import { blendForYou } from '@/src/features/posts/blend';
import { useFeed, useStoryPosts } from '@/src/features/posts/hooks';
import { useMyProfile, useMyStreak, useProfileStats } from '@/src/features/profile/hooks';
import { practiceWeek } from '@/src/features/profile/practice';
import { PracticeLog, WeekStrip, weekSummary, type LogSelection } from '@/src/features/profile/PracticeLog';
import { WeeklyGoal } from '@/src/features/profile/WeeklyGoal';
import { usePortfolio } from '@/src/features/trees/hooks';
import { dayKey, formatClock, formatTime } from '@/src/lib/format';
import { levelFromXp } from '@/src/gamification/levels';
import { TourAnchor } from '@/src/features/tour/TourAnchor';
import { useUiStore } from '@/src/stores/ui';
import { fonts, GUTTER, typography, useTheme } from '@/src/theme';
import type { FeedPost, StoryGroup } from '@/src/types/app';

/** Ticking countdown for the live Larp Check window (2 minutes from firedAt). */
function useSecondsLeft(firedAt: string | undefined): number {
  const end = firedAt ? Date.parse(firedAt) + 120_000 : 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!end) return;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const time = Date.now();
      setNow(time);
      if (time < end) timer = setTimeout(tick, Math.min(1000, end - time));
    }
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [end]);
  return Math.max(0, Math.min(120, Math.ceil((end - now) / 1000)));
}

function LarpBanner({ firedAt, secondsLeft }: { firedAt: string; secondsLeft: number }) {
  const { colors } = useTheme();
  const ink = colors.nightInk;
  if (!secondsLeft) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Post a late Larp Check to reveal other posts"
        onPress={() => router.push('/larp-check')}
        style={[styles.bannerHead, { backgroundColor: colors.surface2, padding: 12, borderRadius: 18 }]}
      >
        <Icon name="bolt" filled size={20} color={colors.accentStrong} />
        <View style={{ flex: 1 }}>
          <Text style={[typography.headline, { color: colors.ink }]}>Larp Check at {formatTime(firedAt)}</Text>
          <Text style={[typography.footnote, { color: colors.muted }]}>Post yours to reveal the others.</Text>
        </View>
        <Text style={[typography.headline, { color: colors.accentStrong }]}>Post late</Text>
      </PressableScale>
    );
  }
  return (
    <View style={[styles.banner, { backgroundColor: colors.night }]}>
      <View style={styles.bannerHead}>
        <View style={[styles.bannerIcon, { backgroundColor: colors.accent }]}>
          <Icon name="bolt" filled size={18} color={colors.accentInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.bannerTitle, { color: ink }]}>Larp Check is live</Text>
          <Text style={[styles.bannerMeta, { color: colors.nightMuted }]}>
            Post before the timer runs out
          </Text>
        </View>
        <View style={[styles.bannerTimer, { borderColor: colors.nightLine }]}>
          <LiveDot size={7} />
          <Text style={[styles.bannerTimerText, { color: ink }]}>{formatClock(secondsLeft)}</Text>
        </View>
      </View>
      <Text style={[styles.bannerSub, { color: colors.nightMuted }]}>
        2 minutes to show what you’re practising. No retakes, no pretending.
      </Text>
      <PressableScale
        onPress={() => router.push('/larp-check')}
        scale={0.975}
        pressedOpacity={0.92}
        accessibilityRole="button"
        accessibilityLabel="Post your Larp Check"
        style={[styles.bannerBtn, { backgroundColor: colors.accent }]}
      >
        <Icon name="camera" size={18} color={colors.accentInk} />
        <Text style={[styles.bannerBtnText, { color: colors.accentInk }]}>Post your Larp Check</Text>
      </PressableScale>
    </View>
  );
}

function TodayTile({
  label,
  name,
  color,
  post,
  minutes,
  ring,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  name: string;
  color: string | undefined;
  /** The latest post in the story; the tile shows its photo, or a photo of its skill. */
  post: FeedPost | undefined;
  minutes: number;
  ring: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const media = post?.media[0];
  const mediaUrl = usePostMediaUrl(media?.kind === 'image' ? media : null);
  return (
    <PressableScale style={styles.story} scale={0.95} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      <View style={[styles.tileRing, { borderColor: ring ? colors.accent : 'transparent' }]}>
        <View style={[styles.tile, { backgroundColor: colors.surface2 }]}>
          {mediaUrl ? (
            <Image source={{ uri: mediaUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : post ? (
            <SkillPhoto
              skill={{ slug: post.skillSlug, name: post.skillName, category: post.skillCategory }}
              seed={post.id}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Scrim extent={0.55} opacity={0.5} />
          {minutes > 0 ? <Text style={styles.tileMinutes}>{minutes}m</Text> : null}
          <View style={styles.tileAvatar}>
            <Avatar name={name} color={color} size={28} />
          </View>
        </View>
      </View>
      <Text style={[styles.storyName, { color: ring ? colors.ink : colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

function StoriesRow({
  groups,
  meId,
  meName,
  meColor,
}: {
  groups: StoryGroup[];
  meId: string | undefined;
  meName: string;
  meColor: string | undefined;
}) {
  const { colors } = useTheme();
  const { storySeen } = useUiStore();
  const today = dayKey(new Date());
  const mine = groups.find((g) => g.userId === meId);
  const others = groups.filter((g) => g.userId !== meId);
  const minutesOf = (g: StoryGroup) => g.items.reduce((sum, p) => sum + p.minutes, 0);
  const latest = (g: StoryGroup) => g.items[g.items.length - 1];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stories} contentContainerStyle={styles.storiesContent}>
      {mine ? (
        <TodayTile
          label="Your story"
          name={meName}
          color={meColor}
          post={latest(mine)}
          minutes={minutesOf(mine)}
          ring
          onPress={() => router.push({ pathname: '/story/[userId]', params: { userId: meId! } })}
          accessibilityLabel="Your story"
        />
      ) : (
        <PressableScale style={styles.story} scale={0.95} onPress={() => router.push('/session/new')} accessibilityRole="button" accessibilityLabel="Add today’s practice">
          <View style={[styles.tileRing, { borderColor: 'transparent' }]}>
            <View style={[styles.tile, styles.addTile, { borderColor: colors.subtle, backgroundColor: colors.surface }]}>
              <View style={[styles.addIcon, { backgroundColor: colors.accent }]}>
                <Icon name="plus" size={16} color={colors.accentInk} weight="bold" />
              </View>
            </View>
          </View>
          <Text style={[styles.storyName, { color: colors.ink }]} numberOfLines={1}>
            Add today
          </Text>
        </PressableScale>
      )}

      {others.map((g) => (
        <TodayTile
          key={g.userId}
          label={g.name.split(' ')[0] ?? g.name}
          name={g.name}
          color={g.color}
          post={latest(g)}
          minutes={minutesOf(g)}
          ring={!storySeen[`${today}:${g.userId}`]}
          onPress={() => router.push({ pathname: '/story/[userId]', params: { userId: g.userId } })}
          accessibilityLabel={`${g.name}’s story`}
        />
      ))}
    </ScrollView>
  );
}

function PracticeCard({ userId }: { userId: string }) {
  const { colors } = useTheme();
  const { data: streak } = useMyStreak();
  const { data: stats, isError, refetch } = useProfileStats(userId);
  const [log, setLog] = useState<LogSelection | null>(null);
  if (!stats) return isError ? (
    <Button title="Retry loading practice" variant="secondary" onPress={() => void refetch()} />
  ) : <Skeleton height={184} radius={24} />;
  const week = practiceWeek(stats, new Date());
  const count = streak?.current ?? 0;
  const shields = streak?.shields ?? 0;

  return (
    <View style={[styles.streak, { backgroundColor: colors.hero }]}>
      <View style={styles.between}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.title2, { color: colors.heroInk }]}>This week</Text>
          <Text style={[typography.subhead, { color: colors.heroMuted }]}>
            {week.count ? weekSummary(week) : 'Log your first session this week.'}
          </Text>
        </View>
        <WeeklyGoal userId={userId} days={week.activeDays} />
      </View>
      <WeekStrip week={week} shields={streak?.shieldDaysUsed} onSelect={(day) => setLog({ weeksAgo: 0, day })} />
      <View style={[styles.between, styles.streakFoot, { borderTopColor: colors.heroLine }]}>
        <View style={styles.streakCountRow}>
          <Icon name="flame" filled size={17} color={count ? colors.flame : colors.heroMuted} />
          <Text style={[typography.subhead, { color: colors.heroInk }]}>{count}-day streak</Text>
          <View style={styles.shields} accessible accessibilityLabel={`${shields} of 2 streak shields`}>
            {[0, 1].map((i) => (
              <Icon key={i} name="shield" filled={i < shields} size={14} color={i < shields ? colors.accentStrong : colors.heroMuted} />
            ))}
          </View>
        </View>
        <Pressable style={styles.logLink} onPress={() => setLog({ weeksAgo: 0 })} accessibilityRole="button">
          <Text style={[typography.subhead, { color: colors.accentStrong }]}>Practice log</Text>
          <Icon name="chevron-right" size={13} color={colors.accentStrong} />
        </Pressable>
      </View>
      {log ? <PracticeLog userId={userId} stats={stats} initial={log} onClose={() => setLog(null)} /> : null}
    </View>
  );
}

export default function HomeScreen() {
  const { colors } = useTheme();
  const { session } = useSession();
  const meId = session?.user?.id;
  const { data: profile } = useMyProfile(meId);
  const { data: unread } = useUnreadCount();
  const unreadChats = useUnreadConversationCount();
  const { data: window } = useTodayWindow();
  const { data: myCheck } = useMyCheck(window?.id);
  const liveLeft = useSecondsLeft(myCheck ? undefined : window?.firedAt);

  const feedTab = useUiStore((s) => s.feedTab);
  const setFeedTab = useUiStore((s) => s.setFeedTab);
  const { data: feed, isLoading: feedLoading, isError: feedError, refetch } = useFeed();
  const { data: storyPosts } = useStoryPosts();
  const { data: portfolio } = usePortfolio(meId);

  const level = levelFromXp(profile?.xp_total ?? 0);
  const showBanner = window && !myCheck;

  const storyGroups = useMemo<StoryGroup[]>(() => {
    const byUser = new Map<string, FeedPost[]>();
    for (const p of storyPosts ?? []) {
      const list = byUser.get(p.userId) ?? [];
      list.push(p);
      byUser.set(p.userId, list);
    }
    return [...byUser.entries()]
      .map(([userId, items]) => ({
        userId,
        name: items[0]!.authorName,
        color: items[0]!.authorColor,
        tier: items[0]!.authorTier,
        items,
      }))
      .sort((a, b) => (a.userId === meId ? -1 : b.userId === meId ? 1 : 0));
  }, [storyPosts, meId]);

  const mySkillIds = useMemo(() => new Set((portfolio ?? []).map((p) => p.skill_id)), [portfolio]);

  const posts = useMemo(() => {
    const all = feed?.posts ?? [];
    if (feedTab === 'following') {
      const ids = new Set([meId, ...(feed?.followingIds ?? [])]);
      return all.filter((p) => ids.has(p.userId));
    }
    // For You: real posts first; official guide posts only fill the gaps while
    // the community is still small (see features/posts/blend.ts).
    return blendForYou(all, mySkillIds);
  }, [feed, feedTab, meId, mySkillIds]);

  return (
    <Screen
      scroll
      padded={false}
      edges={['top']}
      header={
        <TopBar
          left={<Wordmark />}
          right={
            <>
              {window && !myCheck && liveLeft > 0 ? (
                <Pressable
                  onPress={() => router.push('/larp-check')}
                  style={[styles.lcPill, { backgroundColor: colors.primary }]}
                  accessibilityLabel={`Larp Check, ${formatClock(liveLeft)} left`}
                >
                  <LiveDot size={7} />
                  <Text style={[styles.lcPillText, { color: colors.primaryInk }]}>{formatClock(liveLeft)}</Text>
                </Pressable>
              ) : null}
              <View style={[styles.levelPill, { backgroundColor: colors.surface2 }]} accessibilityLabel={`Level ${level.level}`}>
                <Text style={[styles.levelPillLabel, { color: colors.muted }]}>LV</Text>
                <Text style={[styles.levelPillText, { color: colors.ink }]}>{level.level}</Text>
              </View>
              <View style={styles.inboxActions}>
                <TourAnchor id="home-actions" />
                <IconButton
                  name="chat"
                  onPress={() => router.push('/messages')}
                  accessibilityLabel={`Messages${unreadChats ? `, ${unreadChats} unread` : ''}`}
                  badge={unreadChats}
                />
                <IconButton
                  name="bell"
                  onPress={() => router.push('/activity')}
                  accessibilityLabel={`Activity${unread ? `, ${unread} new` : ''}`}
                  badge={unread ?? 0}
                />
              </View>
            </>
          }
        />
      }
    >
      <StoriesRow
        groups={storyGroups}
        meId={meId}
        meName={profile?.display_name ?? 'You'}
        meColor={profile?.avatar_color}
      />

      <View style={styles.section}>
        {meId ? <PracticeCard key={meId} userId={meId} /> : null}
      </View>

      {showBanner ? (
        <View style={styles.section}>
          <LarpBanner firedAt={window.firedAt} secondsLeft={liveLeft} />
        </View>
      ) : null}

      <View style={styles.tabs}>
        <Seg
          variant="tabs"
          options={[
            { value: 'following', label: 'Following' },
            { value: 'foryou', label: 'For You' },
          ]}
          value={feedTab}
          onChange={setFeedTab}
        />
      </View>

      {feedLoading ? (
        <>
          <PostSkeleton />
          <PostSkeleton />
        </>
      ) : feedError && !feed ? (
        <EmptyState icon="inbox" title="Couldn’t load the feed"
          action={<Button title="Try again" variant="secondary" size="sm" onPress={() => void refetch()} />} />
      ) : posts.length === 0 ? (
        <EmptyState
          icon="people"
          title={feedTab === 'following' ? 'Your feed is quiet' : 'Nothing here yet'}
          body={
            feedTab === 'following'
              ? 'Follow people and larpr guides for your skills to fill this feed.'
              : 'New sessions from the community will show up here.'
          }
          action={
            feedTab === 'following' ? (
              <Button title="See For You" variant="secondary" size="sm" onPress={() => setFeedTab('foryou')} />
            ) : undefined
          }
        />
      ) : (
        posts.map((post) => <PostCard key={`${post.kind}:${post.id}`} post={post} meId={meId} />)
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  inboxActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  lcPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, height: 28, marginRight: 4 },
  lcPillText: { fontFamily: fonts.num, fontSize: 16, fontVariant: ['tabular-nums'] },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 10,
    height: 28,
    marginRight: 2,
  },
  levelPillLabel: { fontFamily: fonts.numMedium, fontSize: 12, marginTop: 1 },
  levelPillText: { fontFamily: fonts.num, fontSize: 16 },
  stories: { flexGrow: 0 },
  storiesContent: { gap: 10, paddingHorizontal: GUTTER, paddingTop: 4, paddingBottom: 6 },
  story: { width: 74, alignItems: 'center', gap: 6 },
  tileRing: { borderWidth: 2, borderRadius: 20, padding: 2 },
  tile: { width: 66, height: 90, borderRadius: 16, overflow: 'hidden' },
  addTile: { borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  addIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tileMinutes: {
    position: 'absolute',
    top: 6,
    left: 7,
    color: '#FFFFFF',
    fontFamily: fonts.num,
    fontSize: 15,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 4,
  },
  tileAvatar: { position: 'absolute', left: 6, bottom: 6, borderRadius: 11, borderWidth: 1.5, borderColor: '#FFFFFF' },
  storyName: { fontFamily: fonts.bodyMedium, fontSize: 12, maxWidth: 74, letterSpacing: -0.05 },
  section: { paddingHorizontal: GUTTER, paddingVertical: 8, gap: 10 },
  banner: { borderRadius: 24, padding: 18, gap: 14 },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bannerIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontFamily: fonts.displayHeavy, fontSize: 20, lineHeight: 24 },
  bannerMeta: { fontFamily: fonts.bodyMedium, fontSize: 13, marginTop: 1 },
  bannerTimer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    height: 30,
  },
  bannerTimerText: { fontFamily: fonts.num, fontSize: 17, fontVariant: ['tabular-nums'] },
  bannerSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  bannerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 999 },
  bannerBtnText: { fontFamily: fonts.bodyBold, fontSize: 15.5, letterSpacing: -0.2 },
  streak: { borderRadius: 24, padding: 16, paddingBottom: 2, gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  streakFoot: { borderTopWidth: StyleSheet.hairlineWidth, flexWrap: 'wrap', minHeight: 44 },
  streakCountRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  shields: { flexDirection: 'row', gap: 2, marginLeft: 3 },
  logLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  tabs: { marginTop: 16 },
});
