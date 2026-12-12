import type { Href } from 'expo-router';

export type TourTargetId =
  | 'start'
  | 'home-actions'
  | 'tab:index'
  | 'tab:explore'
  | 'tab:arena'
  | 'tab:trees'
  | 'profile-avatar';

export type TourStep = {
  target: TourTargetId;
  /** Tab shown behind the scrim while this step is up. */
  route?: Href;
  title: string;
  body: string;
};

/** Ordered by how a new member actually uses the app: practise first, then everything around it. */
export const TOUR_STEPS: readonly TourStep[] = [
  {
    target: 'start',
    route: '/',
    title: 'Hit play to practise',
    body: 'Pick a skill and a plan, then start the timer. Add a photo or clip as proof. If you leave, tap the timer here to return.',
  },
  {
    target: 'tab:index',
    route: '/',
    title: 'Your week and your feed',
    body: 'See today’s stories, then tap a day to see your sessions or set a weekly goal. Scroll down for your feed.',
  },
  {
    target: 'home-actions',
    route: '/',
    title: 'Keep an eye up here',
    body: 'Messages and activity live top right. Once a day, at a random moment, a Larp Check goes live here and you get two minutes to post proof.',
  },
  {
    target: 'tab:trees',
    route: '/trees',
    title: 'Trees show what’s next',
    body: 'Each skill is a tree of nodes. Practise the one marked Up next to land it and open the branch after.',
  },
  {
    target: 'tab:explore',
    route: '/explore',
    title: 'Find your people',
    body: 'Search people and sessions, or spin the skill universe and tap a hobby to see who’s practising it.',
  },
  {
    target: 'tab:arena',
    route: '/arena',
    title: 'Compete in the Arena',
    body: 'Side quests, live rooms, leaderboards and meetups. Rankings only count verified practice minutes.',
  },
  {
    target: 'profile-avatar',
    route: '/',
    title: 'Your profile and settings',
    body: 'Tap your avatar from any tab for your stats, skills and history. Open the profile menu for settings, invites and this tour.',
  },
];
