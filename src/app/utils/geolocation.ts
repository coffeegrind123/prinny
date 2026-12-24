import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './desktop-notifications';

/**
 * Tells the desktop shell that our own UI is about to read the location, so
 * its permission handler can tell this request apart from one made by an
 * iframe.
 *
 * Only the Linux shell acts on it: WebKitGTK does not say which frame asked,
 * so the handler grants geolocation only inside a short one-shot window after
 * this call (src-tauri/src/location.rs). macOS, Android and Windows gate it
 * themselves. The command exists on all of them so callers need no branch.
 */
export async function armLocationIntent(): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke('arm_location_intent');
  } catch (e) {
    // An older shell without the command must still let the request through
    // to the engine, which then denies it as it always did.
    console.warn('arm_location_intent unavailable', e);
  }
}

// GeolocationPositionError codes (W3C Geolocation API). Matched by value
// rather than with `instanceof`, which needs the class to exist globally.
const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;
const TIMEOUT = 3;

const geolocationCode = (e: unknown): number | undefined => {
  if (typeof e !== 'object' || e === null || !('code' in e)) return undefined;
  const { code } = e as { code: unknown };
  return typeof code === 'number' ? code : undefined;
};

export const isGeolocationDenied = (e: unknown): boolean =>
  geolocationCode(e) === PERMISSION_DENIED;

/** One sentence for a failed position request, or undefined if `e` is not one. */
export const describeGeolocationError = (e: unknown): string | undefined => {
  switch (geolocationCode(e)) {
    case PERMISSION_DENIED:
      return 'Location access was denied. Allow it for Prinny in your system settings.';
    case POSITION_UNAVAILABLE:
      return 'Your position could not be determined. Check that location services are on (on Linux this needs GeoClue).';
    case TIMEOUT:
      return 'Timed out while finding your position.';
    default:
      return undefined;
  }
};

export type PositionWatch = {
  watchId: number;
  first: GeolocationPosition;
};

/**
 * Starts a position watch and resolves with its first fix.
 *
 * A live share used to send its beacon before any position had arrived, so a
 * denied or unavailable location still started a "live" share that published
 * nothing for its whole duration. Waiting for the first fix makes a failure
 * reject here instead, with the watch already cleared.
 *
 * One `watchPosition` call raises exactly one permission request, so the
 * caller arms the intent once, right before this.
 */
export const watchFirstPosition = (
  geolocation: Geolocation,
  onPosition: (position: GeolocationPosition) => void,
  options?: PositionOptions,
): Promise<PositionWatch> =>
  new Promise((resolve, reject) => {
    let settled = false;
    // Filled in once watchPosition returns; read by callbacks that may run
    // before that.
    const watch: { id?: number } = {};
    let early: { position?: GeolocationPosition; error?: GeolocationPositionError } | undefined;

    const settle = (position?: GeolocationPosition, error?: GeolocationPositionError) => {
      if (settled) return;

      // An engine may call back synchronously from inside watchPosition,
      // before its id is known; hold the outcome until it is.
      const watchId = watch.id;
      if (watchId === undefined) {
        early = { position, error };
        return;
      }

      settled = true;
      if (position) {
        resolve({ watchId, first: position });
        return;
      }
      geolocation.clearWatch(watchId);
      reject(error);
    };

    watch.id = geolocation.watchPosition(
      (position) => {
        onPosition(position);
        settle(position);
      },
      (error) => settle(undefined, error),
      options,
    );

    if (early) settle(early.position, early.error);
  });
