import type { Settings } from '../../state/settings';

/**
 * Our media settings and the localStorage keys Element Call keeps the same
 * choices under.
 *
 * Element Call is served from our own origin (see CallEmbed.getWidget), so it
 * shares our localStorage. Its `Setting` class stores each value as JSON under
 * `matrix-setting-<name>` and reads it when the widget loads
 * (element-call `src/settings/settings.ts`, v0.30.1). Writing those keys is
 * therefore how the call gets the microphone, speaker, camera and audio
 * processing chosen in our settings, without a widget API action.
 *
 * Both directions are kept in step: a device picked in the call's own
 * settings writes the same key, and the `storage` event it fires in our window
 * updates our setting. Patch 0007 in `element-call/patches/` makes the call
 * listen for the reverse, so a change made in our settings during a call
 * reaches it without rejoining.
 */
type DeviceKey = 'audioInputId' | 'audioOutputId' | 'videoInputId';
type SwitchKey = 'echoCancellation' | 'noiseSuppression' | 'autoGainControl';
export type CallMediaSettingKey = DeviceKey | SwitchKey;

const DEVICE_KEYS: Record<DeviceKey, string> = {
  audioInputId: 'matrix-setting-audio-input',
  audioOutputId: 'matrix-setting-audio-output',
  videoInputId: 'matrix-setting-video-input',
};

const SWITCH_KEYS: Record<SwitchKey, string> = {
  echoCancellation: 'matrix-setting-echo-cancellation',
  noiseSuppression: 'matrix-setting-noise-suppression',
  autoGainControl: 'matrix-setting-auto-gain-control',
};

// Element Call's own defaults for the switches, used when its key is removed.
const SWITCH_DEFAULT = true;

export const CALL_MEDIA_SETTING_KEYS = [
  ...(Object.keys(DEVICE_KEYS) as DeviceKey[]),
  ...(Object.keys(SWITCH_KEYS) as SwitchKey[]),
];

export type CallMediaSettings = Pick<Settings, CallMediaSettingKey>;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const isDeviceKey = (key: CallMediaSettingKey): key is DeviceKey => key in DEVICE_KEYS;

export const callStorageKey = (key: CallMediaSettingKey): string =>
  isDeviceKey(key) ? DEVICE_KEYS[key] : SWITCH_KEYS[key];

/**
 * Writes our values where Element Call reads them.
 *
 * Our "system default" (empty id) removes the device key rather than storing
 * "": with no stored value the call picks the browser's default device itself,
 * and for the speaker an empty id is the call's own "follow the default" entry,
 * so both spellings agree. A value already stored is not written again, which
 * keeps each change to one `storage` event.
 */
export function writeCallMediaSettings(settings: CallMediaSettings, storage: StorageLike): void {
  CALL_MEDIA_SETTING_KEYS.forEach((key) => {
    const storageKey = callStorageKey(key);
    const value = settings[key];

    if (typeof value === 'string' && value === '') {
      if (storage.getItem(storageKey) !== null) {
        storage.removeItem(storageKey);
      }
      return;
    }

    const encoded = JSON.stringify(value);
    if (storage.getItem(storageKey) !== encoded) {
      storage.setItem(storageKey, encoded);
    }
  });
}

export type CallMediaChange = {
  [K in CallMediaSettingKey]: { key: K; value: Settings[K] };
}[CallMediaSettingKey];

/**
 * Reads one change the call made to its own keys back into our terms, or
 * undefined when the key is not one of them or the stored value is not what
 * Element Call writes (logged, so a format change upstream shows up).
 */
export function readCallMediaChange(
  storageKey: string,
  newValue: string | null,
): CallMediaChange | undefined {
  const key = CALL_MEDIA_SETTING_KEYS.find((k) => callStorageKey(k) === storageKey);
  if (!key) return undefined;

  if (newValue === null) {
    return isDeviceKey(key) ? { key, value: '' } : { key, value: SWITCH_DEFAULT };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(newValue);
  } catch {
    console.warn('Element Call stored a setting we cannot read', storageKey, newValue);
    return undefined;
  }

  if (isDeviceKey(key)) {
    // The call stores `undefined` as no value at all, never as JSON, so a
    // non-string here is a format we do not know.
    if (typeof parsed !== 'string') {
      console.warn('Element Call stored a device id that is not a string', storageKey, newValue);
      return undefined;
    }
    return { key, value: parsed };
  }

  if (typeof parsed !== 'boolean') {
    console.warn('Element Call stored a switch that is not a boolean', storageKey, newValue);
    return undefined;
  }
  return { key, value: parsed };
}
