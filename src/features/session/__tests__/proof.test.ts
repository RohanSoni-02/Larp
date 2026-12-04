import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { isClipTooLong, MAX_CLIP_MS, pickProofFromLibrary, proofFromAsset } from '../proof';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

const launchLibrary = ImagePicker.launchImageLibraryAsync as jest.MockedFunction<typeof ImagePicker.launchImageLibraryAsync>;

function asset(overrides: Partial<ImagePicker.ImagePickerAsset>): ImagePicker.ImagePickerAsset {
  return { uri: 'file:///proof.jpg', width: 1080, height: 1350, type: 'image', ...overrides };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('isClipTooLong', () => {
  it('accepts a full 30 s clip, including container rounding', () => {
    expect(isClipTooLong(MAX_CLIP_MS)).toBe(false);
    expect(isClipTooLong(MAX_CLIP_MS + 400)).toBe(false);
  });

  it('rejects clips clearly over the cap', () => {
    expect(isClipTooLong(31_000)).toBe(true);
  });

  it('lets clips of unknown length through', () => {
    expect(isClipTooLong(null)).toBe(false);
    expect(isClipTooLong(undefined)).toBe(false);
  });
});

describe('proofFromAsset', () => {
  it('keeps the duration for clips only', () => {
    expect(proofFromAsset(asset({ type: 'video', uri: 'file:///clip.mp4', duration: 12_000 }))).toEqual({
      uri: 'file:///clip.mp4',
      kind: 'video',
      durationMs: 12_000,
    });
    expect(proofFromAsset(asset({ duration: 5 }))).toEqual({ uri: 'file:///proof.jpg', kind: 'image', durationMs: null });
  });
});

describe('pickProofFromLibrary', () => {
  it('returns null when the picker is cancelled', async () => {
    launchLibrary.mockResolvedValue({ canceled: true, assets: null });
    await expect(pickProofFromLibrary()).resolves.toBeNull();
  });

  it('returns the picked photo', async () => {
    launchLibrary.mockResolvedValue({ canceled: false, assets: [asset({})] });
    await expect(pickProofFromLibrary()).resolves.toEqual({ uri: 'file:///proof.jpg', kind: 'image', durationMs: null });
    expect(launchLibrary).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['images', 'videos'], videoMaxDuration: 30 }));
  });

  it('refuses clips over 30 s and says why', async () => {
    launchLibrary.mockResolvedValue({ canceled: false, assets: [asset({ type: 'video', duration: 45_000 })] });
    await expect(pickProofFromLibrary()).resolves.toBeNull();
    expect(Alert.alert).toHaveBeenCalledWith('Clip too long', expect.stringContaining('30 seconds'));
  });
});
