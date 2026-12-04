import { Alert } from 'react-native';

/** `onError` handler that tells the user a tap didn't go through. */
export function alertError(title: string) {
  return (e: unknown) => Alert.alert(title, e instanceof Error ? e.message : 'Try again.');
}
