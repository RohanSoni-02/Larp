import * as ImagePicker from 'expo-image-picker';
import { Alert, Platform } from 'react-native';

import type { ActiveSession } from '@/src/stores/session';

/** A photo or clip attached to the active session, still on the device. */
export type Proof = NonNullable<ActiveSession['localMedia']>;

/** The `media` table rejects clips longer than 30 s. */
export const MAX_CLIP_SEC = 30;
export const MAX_CLIP_MS = MAX_CLIP_SEC * 1000;
/** Containers round the last frame up, so a full-length clip can read a touch over. */
const CLIP_GRACE_MS = 500;

export function isClipTooLong(durationMs: number | null | undefined): boolean {
  return (durationMs ?? 0) > MAX_CLIP_MS + CLIP_GRACE_MS;
}

export function proofFromAsset(asset: ImagePicker.ImagePickerAsset): Proof {
  const isVideo = asset.type === 'video';
  // The web picker reports the <video> element's duration, which is in seconds.
  const durationMs = asset.duration == null ? null : Platform.OS === 'web' ? asset.duration * 1000 : asset.duration;
  return { uri: asset.uri, kind: isVideo ? 'video' : 'image', durationMs: isVideo ? durationMs : null };
}

/** Pick an existing photo or clip. Null when cancelled or the clip is over the cap. */
export async function pickProofFromLibrary(): Promise<Proof | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    quality: 0.8,
    videoMaxDuration: MAX_CLIP_SEC,
    allowsEditing: false,
  });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  const proof = proofFromAsset(asset);
  if (proof.kind === 'video' && isClipTooLong(proof.durationMs)) {
    Alert.alert('Clip too long', `Proof clips can be up to ${MAX_CLIP_SEC} seconds. Trim it and try again.`);
    return null;
  }
  return proof;
}
