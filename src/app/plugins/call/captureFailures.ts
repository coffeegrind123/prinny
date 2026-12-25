import { getSystemPermissionStatus } from '../../utils/system-permissions';
import { mobileOrTablet } from '../../utils/user-agent';

export type CaptureSource = 'microphone' | 'camera';

const watched = new WeakSet<MediaDevices>();

/** How long a refusal also answers the next request for the same sources. */
const REFUSAL_REPEAT_MS = 1000;

const requestedSources = (constraints?: MediaStreamConstraints): CaptureSource[] => {
  const sources: CaptureSource[] = [];
  if (constraints?.audio) sources.push('microphone');
  if (constraints?.video) sources.push('camera');
  return sources;
};

const isRefusal = (e: unknown): boolean => {
  // By name: the widget's DOMException is another realm's class.
  const name = (e as { name?: unknown } | undefined)?.name;
  return name === 'NotAllowedError' || name === 'SecurityError';
};

const untilVisible = (): Promise<void> =>
  new Promise((resolve) => {
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      document.removeEventListener('visibilitychange', check);
      resolve();
    };
    document.addEventListener('visibilitychange', check);
    check();
  });

const isAllowed = async (source: CaptureSource): Promise<boolean> => {
  const status = await getSystemPermissionStatus(source);
  if (status) return status.granted;
  try {
    const { state } = await navigator.permissions.query({ name: source } as PermissionDescriptor);
    return state === 'granted';
  } catch {
    // No Permissions API, or one that does not know this name.
    return false;
  }
};

/** Which of these the app may use now, as far as the platform will say. */
export async function allowedSources(sources: CaptureSource[]): Promise<CaptureSource[]> {
  const allowed = await Promise.all(sources.map(isAllowed));
  return sources.filter((_, i) => allowed[i]);
}

/**
 * Reports every microphone or camera request that fails in the call widget.
 *
 * Element Call only logs these: it tells its host nothing, and a switch turned
 * on in vain never changes state, so the host cannot tell from its messages
 * either. The widget is same-origin, so its `getUserMedia` can be wrapped from
 * here. That covers joining, unmuting and changing the device alike.
 *
 * Joining with video asks for both at once, and refusing one refuses both. Then
 * the allowed one is opened alone and returned: LiveKit publishes whichever
 * tracks it gets. Turning it on afterwards instead would race LiveKit's own
 * second attempt at both, and wait for a track that never comes.
 *
 * When a certain device was chosen, LiveKit retries a failed request at once with
 * a looser match. Android would show its dialog again, and a second refusal is
 * its last, so the first answer stands for the retry too.
 *
 * Android takes the camera away from an app in the background. LiveKit reopens
 * it right then, is refused, and gives up with the camera shown as on. So that
 * request waits until the app is back.
 */
export function watchCaptureFailures(
  mediaDevices: MediaDevices,
  onFailure: (sources: CaptureSource[], refused: boolean) => void,
): void {
  if (watched.has(mediaDevices)) return;
  watched.add(mediaDevices);

  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  let lastRefusal: { sources: string; error: unknown; at: number } | undefined;

  mediaDevices.getUserMedia = async (constraints) => {
    const sources = requestedSources(constraints);
    if (
      lastRefusal?.sources === sources.join() &&
      Date.now() - lastRefusal.at < REFUSAL_REPEAT_MS
    ) {
      throw lastRefusal.error;
    }

    try {
      if (constraints?.video && mobileOrTablet()) await untilVisible();
      return await getUserMedia(constraints);
    } catch (e) {
      if (!isRefusal(e)) {
        onFailure(sources, false);
        throw e;
      }

      const allowed = sources.length > 1 ? await allowedSources(sources) : [];
      if (allowed.length === 1) {
        const [source] = allowed;
        const stream = await getUserMedia(
          source === 'microphone' ? { audio: constraints?.audio } : { video: constraints?.video },
        ).catch(() => undefined);
        if (stream) {
          onFailure(
            sources.filter((other) => other !== source),
            true,
          );
          return stream;
        }
      }
      lastRefusal = { sources: sources.join(), error: e, at: Date.now() };
      onFailure(sources, true);
      throw e;
    }
  };
}
