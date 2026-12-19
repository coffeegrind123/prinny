/**
 * Sends everything the app plays to the speaker chosen in settings.
 *
 * Only engines with `HTMLMediaElement.setSinkId` can route audio: Chromium
 * (WebView2, desktop Chrome) and Firefox 116+. WebKit (WKWebView, WebKitGTK,
 * Safari) has none, so there the setting is hidden and sound follows the
 * system output.
 *
 * Element Call plays in its own document and gets the speaker through its own
 * setting (`plugins/call/callDeviceSettings.ts`); this covers our document:
 * notification and call sounds, voice messages, audio and video messages and
 * embeds.
 */
type SinkElement = HTMLMediaElement & {
  sinkId?: string;
  setSinkId?: (sinkId: string) => Promise<void>;
};

export const supportsOutputSelection = (): boolean =>
  typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

let currentSinkId = '';

/**
 * Points one element at the chosen speaker. Elements the app creates without
 * attaching them (`new Audio()`) must call this themselves; attached ones are
 * found by `installAudioOutputRouting`.
 *
 * A speaker that is no longer there makes `setSinkId` reject with
 * NotFoundError; the element then goes back to the system default instead of
 * staying wherever it was.
 */
export function routeMediaElement(element: HTMLMediaElement): void {
  const el = element as SinkElement;
  if (!el.setSinkId || el.sinkId === currentSinkId) return;

  const wanted = currentSinkId;
  el.setSinkId(wanted).catch((e: unknown) => {
    console.warn('Could not route audio to the chosen speaker', wanted, e);
    if (wanted !== '' && el.sinkId !== '') {
      el.setSinkId?.('').catch(() => undefined);
    }
  });
}

const routeTree = (node: Node): void => {
  if (node instanceof HTMLMediaElement) {
    routeMediaElement(node);
    return;
  }
  if (node instanceof Element) {
    node
      .querySelectorAll('audio, video')
      .forEach((el) => routeMediaElement(el as HTMLMediaElement));
  }
};

/** Changes the speaker for every element in the document, and for later ones. */
export function setAudioOutput(sinkId: string): void {
  currentSinkId = sinkId;
  if (typeof document === 'undefined') return;
  routeTree(document.documentElement);
}

/**
 * Watches the document for media elements and routes each as it appears.
 * `play` is also caught (it does not bubble, so in the capture phase), for an
 * element whose sink a page script reset. Returns the teardown.
 */
export function installAudioOutputRouting(): () => void {
  if (!supportsOutputSelection()) return () => undefined;

  const observer = new MutationObserver((records) => {
    records.forEach((record) => record.addedNodes.forEach(routeTree));
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  const onPlay = (event: Event) => {
    if (event.target instanceof HTMLMediaElement) routeMediaElement(event.target);
  };
  document.addEventListener('play', onPlay, true);

  routeTree(document.documentElement);

  return () => {
    observer.disconnect();
    document.removeEventListener('play', onPlay, true);
  };
}
