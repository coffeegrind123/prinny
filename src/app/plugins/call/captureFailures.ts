import { getSystemPermissionStatus } from '../../utils/system-permissions';

export type CaptureSource = 'microphone' | 'camera';

const watched = new WeakSet<MediaDevices>();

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
 */
export function watchCaptureFailures(
  mediaDevices: MediaDevices,
  onFailure: (sources: CaptureSource[], refused: boolean) => void,
): void {
  if (watched.has(mediaDevices)) return;
  watched.add(mediaDevices);

  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = async (constraints) => {
    try {
      return await getUserMedia(constraints);
    } catch (e) {
      const sources = requestedSources(constraints);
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
      onFailure(sources, true);
      throw e;
    }
  };
}
