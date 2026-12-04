import { router } from 'expo-router';

/** Back, or home when there's no history (a refreshed or deep-linked page on web). */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
