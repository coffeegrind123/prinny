import { describe, expect, it, vi } from 'vitest';
import {
  CallMediaSettings,
  StorageLike,
  callStorageKey,
  readCallMediaChange,
  writeCallMediaSettings,
} from './callDeviceSettings';

const memoryStorage = () => {
  const map = new Map<string, string>();
  const storage: StorageLike & { map: Map<string, string> } = {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      map.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      map.delete(key);
    }),
  };
  return storage;
};

const defaults: CallMediaSettings = {
  audioInputId: '',
  audioOutputId: '',
  videoInputId: '',
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

describe('callStorageKey', () => {
  // The names Element Call v0.30.1 uses (src/settings/settings.ts). A wrong
  // one is silently never read.
  it('uses Element Call keys', () => {
    expect(callStorageKey('audioInputId')).toBe('matrix-setting-audio-input');
    expect(callStorageKey('audioOutputId')).toBe('matrix-setting-audio-output');
    expect(callStorageKey('videoInputId')).toBe('matrix-setting-video-input');
    expect(callStorageKey('echoCancellation')).toBe('matrix-setting-echo-cancellation');
    expect(callStorageKey('noiseSuppression')).toBe('matrix-setting-noise-suppression');
    expect(callStorageKey('autoGainControl')).toBe('matrix-setting-auto-gain-control');
  });
});

describe('writeCallMediaSettings', () => {
  it('stores devices and switches as JSON', () => {
    const storage = memoryStorage();
    writeCallMediaSettings(
      { ...defaults, audioOutputId: 'spk', videoInputId: 'cam', noiseSuppression: false },
      storage,
    );
    expect(storage.map.get('matrix-setting-audio-output')).toBe('"spk"');
    expect(storage.map.get('matrix-setting-video-input')).toBe('"cam"');
    expect(storage.map.get('matrix-setting-noise-suppression')).toBe('false');
    expect(storage.map.get('matrix-setting-echo-cancellation')).toBe('true');
  });

  it('removes a device key for the system default', () => {
    const storage = memoryStorage();
    storage.map.set('matrix-setting-audio-input', '"mic"');
    writeCallMediaSettings(defaults, storage);
    expect(storage.map.has('matrix-setting-audio-input')).toBe(false);
    expect(storage.map.has('matrix-setting-audio-output')).toBe(false);
  });

  it('writes nothing that is already stored', () => {
    const storage = memoryStorage();
    writeCallMediaSettings({ ...defaults, audioInputId: 'mic' }, storage);
    vi.mocked(storage.setItem).mockClear();
    vi.mocked(storage.removeItem).mockClear();
    writeCallMediaSettings({ ...defaults, audioInputId: 'mic' }, storage);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });
});

describe('readCallMediaChange', () => {
  it('reads a device the call chose', () => {
    expect(readCallMediaChange('matrix-setting-audio-output', '"spk"')).toEqual({
      key: 'audioOutputId',
      value: 'spk',
    });
  });

  it('reads a removed device key as the system default', () => {
    expect(readCallMediaChange('matrix-setting-video-input', null)).toEqual({
      key: 'videoInputId',
      value: '',
    });
  });

  it('reads switches, and a removed switch as on', () => {
    expect(readCallMediaChange('matrix-setting-auto-gain-control', 'false')).toEqual({
      key: 'autoGainControl',
      value: false,
    });
    expect(readCallMediaChange('matrix-setting-echo-cancellation', null)).toEqual({
      key: 'echoCancellation',
      value: true,
    });
  });

  it('ignores other keys and values of the wrong shape', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(readCallMediaChange('matrix-setting-reactions-show', 'true')).toBeUndefined();
    expect(readCallMediaChange('settings', '{}')).toBeUndefined();
    expect(readCallMediaChange('matrix-setting-audio-input', '{bad')).toBeUndefined();
    expect(readCallMediaChange('matrix-setting-audio-input', '3')).toBeUndefined();
    expect(readCallMediaChange('matrix-setting-noise-suppression', '"yes"')).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('round-trips what write stores', () => {
    const storage = memoryStorage();
    const chosen = { ...defaults, audioInputId: 'mic', echoCancellation: false };
    writeCallMediaSettings(chosen, storage);
    storage.map.forEach((value, key) => {
      const change = readCallMediaChange(key, value);
      expect(change).toBeDefined();
      if (change) expect(change.value).toBe(chosen[change.key]);
    });
  });
});
