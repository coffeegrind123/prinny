import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SystemPermission,
  getSystemPermissionStatus,
  isBlockedAfterRefusal,
  openSystemPermissionSettings,
} from '../utils/system-permissions';

export type BlockedPermission = {
  /** Only Android's settings can allow it now; asking shows no dialog. */
  blocked: boolean;
  /** Call after each refusal. */
  checkRefusal: () => Promise<void>;
  openSettings: () => void;
};

/**
 * The way out of a permission Android no longer asks about.
 *
 * `onReturn` runs when the user comes back from the settings page opened here,
 * with Android's answer. `blocked` is cleared then even if the answer is still
 * no: "Ask every time" in the settings makes the dialog available again, and
 * Android has no way to tell that apart from a block without asking.
 */
export function useBlockedPermission(
  permission: SystemPermission,
  onReturn: (granted: boolean) => void,
): BlockedPermission {
  const [blocked, setBlocked] = useState(false);
  const awaitingReturnRef = useRef(false);
  const onReturnRef = useRef(onReturn);
  onReturnRef.current = onReturn;

  useEffect(() => {
    let live = true;

    const handleVisibility = async () => {
      if (document.visibilityState !== 'visible' || !awaitingReturnRef.current) return;
      awaitingReturnRef.current = false;
      const status = await getSystemPermissionStatus(permission);
      if (!live) return;
      setBlocked(false);
      onReturnRef.current(status?.granted ?? false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [permission]);

  const checkRefusal = useCallback(async () => {
    setBlocked(await isBlockedAfterRefusal(permission));
  }, [permission]);

  const openSettings = useCallback(() => {
    awaitingReturnRef.current = true;
    openSystemPermissionSettings(permission).catch((err) => {
      awaitingReturnRef.current = false;
      console.warn(`[permissions] could not open the settings for ${permission}:`, err);
    });
  }, [permission]);

  return { blocked, checkRefusal, openSettings };
}
