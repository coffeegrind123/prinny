import { isAndroid } from './platform';

/** Names shared with SystemPermissionsPlugin.kt. */
export type SystemPermission = 'microphone' | 'camera' | 'location' | 'notifications';

export type SystemPermissionStatus = {
  granted: boolean;
  /**
   * Whether Android is known to show its dialog again. Only meaningful right
   * after a refusal: before the first request it is false as well.
   */
  canAskAgain: boolean;
};

/** Android's own answer, or undefined where there is nobody to ask. */
export async function getSystemPermissionStatus(
  permission: SystemPermission,
): Promise<SystemPermissionStatus | undefined> {
  if (!(await isAndroid())) return undefined;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<SystemPermissionStatus>('plugin:system-permissions|get_status', {
      permission,
    });
  } catch (err) {
    // An older shell without the plugin keeps the behaviour it had.
    console.warn(`[permissions] no status for ${permission}:`, err);
    return undefined;
  }
}

/**
 * Whether a permission that was just refused can only be allowed in Android's
 * settings. After the second refusal Android answers every request with "no"
 * and shows nothing, so asking again looks like a dead button.
 */
export async function isBlockedAfterRefusal(permission: SystemPermission): Promise<boolean> {
  const status = await getSystemPermissionStatus(permission);
  return status !== undefined && !status.granted && !status.canAskAgain;
}

/** Opens Prinny's page in Android's settings. */
export async function openSystemPermissionSettings(permission: SystemPermission): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('plugin:system-permissions|open_settings', { permission });
}
