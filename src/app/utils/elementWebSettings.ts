import { AccountDataEvents, ClientEvent, MatrixClient, MatrixEvent } from 'matrix-js-sdk';

/**
 * Element web keeps its account-level settings in one account-data event,
 * `im.vector.web.settings`, one key per setting. We read and write a few of them so the same
 * data is shared with Element: room-list sections (`RoomList.*`) and policy lists
 * (`mjolnirRooms`, `mjolnirPersonalRoom`).
 *
 * Every write replaces the whole event, so it has to start from the newest content. A write
 * has no local echo: the server's copy comes back down /sync a round trip later. So after a
 * successful write the content is held here as pending until /sync delivers the event, and
 * every reader and writer goes through this one copy. With a copy per feature, a sections
 * write made within that round trip of a policy-list write would start from content without
 * the policy keys, and put the old ones back.
 */
export const ELEMENT_WEB_SETTINGS_EVENT = 'im.vector.web.settings';

type Entry = {
  pending?: Record<string, unknown>;
  listeners: Set<() => void>;
  teardown?: () => void;
};

const clientState = new WeakMap<MatrixClient, Entry>();

const getEntry = (mx: MatrixClient): Entry => {
  let entry = clientState.get(mx);
  if (!entry) {
    entry = { listeners: new Set() };
    clientState.set(mx, entry);
  }
  return entry;
};

const notify = (entry: Entry) => entry.listeners.forEach((listener) => listener());

const ensureListener = (mx: MatrixClient, entry: Entry) => {
  if (entry.teardown) {
    return;
  }

  const onAccountData = (event: MatrixEvent) => {
    if (event.getType() !== ELEMENT_WEB_SETTINGS_EVENT) {
      return;
    }
    entry.pending = undefined;
    notify(entry);
  };

  mx.on(ClientEvent.AccountData, onAccountData);
  entry.teardown = () => mx.removeListener(ClientEvent.AccountData, onAccountData);
};

/** The newest content: a write not yet echoed by /sync, else the client's copy. */
export const readWebSettings = (mx: MatrixClient): unknown => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  return (
    entry.pending ??
    mx.getAccountData(ELEMENT_WEB_SETTINGS_EVENT as keyof AccountDataEvents)?.getContent()
  );
};

/** Calls `listener` whenever the content changes, from /sync or from a write here. */
export const subscribeWebSettings = (mx: MatrixClient, listener: () => void): (() => void) => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
};

/** Writes the whole event and holds it as pending until /sync returns it. */
export const writeWebSettings = async (
  mx: MatrixClient,
  content: Record<string, unknown>,
): Promise<void> => {
  await mx.setAccountData(
    ELEMENT_WEB_SETTINGS_EVENT as keyof AccountDataEvents,
    content as AccountDataEvents[keyof AccountDataEvents],
  );
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  entry.pending = content;
  notify(entry);
};

/** `content` as a plain object, or a new empty one, for merging a key into. */
export const asSettingsObject = (content: unknown): Record<string, unknown> =>
  typeof content === 'object' && content !== null && !Array.isArray(content)
    ? { ...(content as Record<string, unknown>) }
    : {};
