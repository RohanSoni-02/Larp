import { Alert, Platform, Share } from 'react-native';

/**
 * Open the share sheet. Browsers without the Web Share API (most desktop
 * browsers) get the text copied to the clipboard instead, since
 * react-native-web's Share just rejects there.
 */
export async function shareText(message: string): Promise<void> {
  try {
    await Share.share({ message });
  } catch (e) {
    if (Platform.OS !== 'web' || (e instanceof Error && e.name === 'AbortError')) return;
    try {
      await navigator.clipboard.writeText(message);
      Alert.alert('Copied', 'Paste it anywhere to share.');
    } catch {
      Alert.alert('Copy this to share', message);
    }
  }
}
