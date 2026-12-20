import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  ClientEvent,
  MatrixClient,
  MatrixEvent,
  Preset,
  Room,
  RoomEvent,
  RoomStateEvent,
} from 'matrix-js-sdk';
import { KnownMembership } from 'matrix-js-sdk/lib/types';
import { useMatrixClient } from './useMatrixClient';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import {
  readWebSettings,
  subscribeWebSettings,
  writeWebSettings,
} from '../utils/elementWebSettings';
import {
  ALL_RULE_TYPES,
  kindOfEntity,
  parseListSettings,
  parseRule,
  PERSONAL_LIST_NAME,
  PERSONAL_LIST_TOPIC,
  POLICY_RULE_TYPES,
  PolicyList,
  PolicyListSettings,
  PolicyMatch,
  PolicyMatcher,
  PolicyRule,
  ruleContent,
  ruleStateKey,
  withListAdded,
  withListRemoved,
  withPersonalList,
} from '../utils/policyLists';
import { forgetCachedList, readCachedRules, writeCachedRules } from '../utils/policyRulesCache';

/**
 * One store per client for policy lists: which lists are subscribed (Element's
 * `im.vector.web.settings` keys) and the rules their rooms hold. The matcher is rebuilt only
 * when a rule event lands in a subscribed room, a list room is joined or left, or the
 * subscriptions change, so the timeline's per-message lookup is a map read.
 *
 * Rules are read from the room's current state, so a list counts only while this account is
 * joined to its room (as in Element: subscribing joins, and leaving the room ends it).
 */
type PolicyEntry = {
  settings?: PolicyListSettings;
  lists?: PolicyList[];
  /** The lists in effect at the last build: the subscriptions plus cached ones still loading. */
  roomIds?: string[];
  matcher?: PolicyMatcher;
  listeners: Set<() => void>;
  teardown?: () => void;
};

const clientState = new WeakMap<MatrixClient, PolicyEntry>();

const getEntry = (mx: MatrixClient): PolicyEntry => {
  let entry = clientState.get(mx);
  if (!entry) {
    entry = { listeners: new Set() };
    clientState.set(mx, entry);
  }
  return entry;
};

const notify = (entry: PolicyEntry) => entry.listeners.forEach((listener) => listener());

const RULE_TYPE_SET = new Set(ALL_RULE_TYPES);

const isJoined = (room: Room | null): room is Room =>
  !!room && room.getMyMembership() === KnownMembership.Join;

/** Every live rule in a list room, or none when this account is not in it. */
export const readListRules = (room: Room | null): PolicyRule[] => {
  if (!isJoined(room)) {
    return [];
  }
  const rules: PolicyRule[] = [];
  ALL_RULE_TYPES.forEach((type) => {
    room.currentState.getStateEvents(type).forEach((event) => {
      const rule = parseRule(type, event.getStateKey(), event.getContent());
      if (rule) {
        rules.push(rule);
      }
    });
  });
  return rules;
};

const getSettingsOf = (mx: MatrixClient, entry: PolicyEntry): PolicyListSettings => {
  if (!entry.settings) {
    entry.settings = parseListSettings(readWebSettings(mx));
  }
  return entry.settings;
};

const ensureListener = (mx: MatrixClient, entry: PolicyEntry) => {
  if (entry.teardown) {
    return;
  }

  const invalidateLists = () => {
    entry.lists = undefined;
    entry.matcher = undefined;
    notify(entry);
  };
  const tracks = (roomId: string | undefined) =>
    !!roomId &&
    (getSettingsOf(mx, entry).roomIds.includes(roomId) || !!entry.roomIds?.includes(roomId));

  const onSettings = () => {
    entry.settings = undefined;
    invalidateLists();
  };
  const onState = (event: MatrixEvent) => {
    if (!RULE_TYPE_SET.has(event.getType())) {
      return;
    }
    if (tracks(event.getRoomId())) {
      invalidateLists();
    }
  };
  const onRoom = (room: Room) => {
    if (tracks(room.roomId)) {
      invalidateLists();
    }
  };

  const unsubscribeSettings = subscribeWebSettings(mx, onSettings);
  mx.on(RoomStateEvent.Events, onState);
  mx.on(ClientEvent.Room, onRoom);
  mx.on(RoomEvent.MyMembership, onRoom);
  entry.teardown = () => {
    unsubscribeSettings();
    mx.removeListener(RoomStateEvent.Events, onState);
    mx.removeListener(ClientEvent.Room, onRoom);
    mx.removeListener(RoomEvent.MyMembership, onRoom);
  };
};

const getSettings = (mx: MatrixClient): PolicyListSettings => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  return getSettingsOf(mx, entry);
};

const getLists = (mx: MatrixClient): PolicyList[] => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  if (!entry.lists) {
    const userId = mx.getUserId() ?? '';
    const cached = readCachedRules(userId);
    const live = new Map<string, PolicyRule[]>();
    // At startup the subscriptions come from the local sync store, which can predate the
    // newest one (or not be loaded at all). A cached list whose room the client does not know
    // yet counts too: that is exactly the window before /sync catches up. A list that was
    // unsubscribed still has its room (left or not), so it does not come back this way.
    const subscribed = getSettingsOf(mx, entry).roomIds;
    const pending = [...cached.keys()].filter(
      (roomId) => !subscribed.includes(roomId) && !mx.getRoom(roomId),
    );
    const roomIds = [...subscribed, ...pending];
    entry.roomIds = roomIds;
    entry.lists = roomIds.map((roomId) => {
      const room = mx.getRoom(roomId);
      // Not loaded yet (startup, before the room reaches the client): the rules it had last
      // time, so a banned sender's messages do not show for the seconds that takes.
      if (!room) {
        return { roomId, rules: cached.get(roomId) ?? [] };
      }
      const rules = readListRules(room);
      live.set(roomId, rules);
      return { roomId, rules };
    });
    writeCachedRules(userId, roomIds, live, cached);
  }
  return entry.lists;
};

/** The matcher over every subscribed list, for code outside React (notifications). */
export const getPolicyMatcher = (mx: MatrixClient): PolicyMatcher => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  if (!entry.matcher) {
    entry.matcher = new PolicyMatcher(getLists(mx));
  }
  return entry.matcher;
};

const subscribe = (mx: MatrixClient, listener: () => void): (() => void) => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
};

const usePolicyStore = <T>(read: (mx: MatrixClient) => T): T => {
  const mx = useMatrixClient();
  return useSyncExternalStore(
    useCallback((listener: () => void) => subscribe(mx, listener), [mx]),
    useCallback(() => read(mx), [mx, read]),
  );
};

/** Whether policy lists are in effect here: the `policyLists` setting. */
export const usePolicyListsEnabled = (): boolean => {
  const [enabled] = useSetting(settingsAtom, 'policyLists');
  return enabled;
};

export const usePolicyListSettings = (): PolicyListSettings => usePolicyStore(getSettings);

export const usePolicyListRules = (): PolicyList[] => usePolicyStore(getLists);

/** The matcher while the setting is on, else undefined. */
export const usePolicyMatcher = (): PolicyMatcher | undefined => {
  const enabled = usePolicyListsEnabled();
  const matcher = usePolicyStore(getPolicyMatcher);
  return enabled ? matcher : undefined;
};

/** The rule hiding this sender's messages, if the setting is on and one matches. */
export const useSenderPolicyMatch = (senderId: string | undefined): PolicyMatch | undefined => {
  const matcher = usePolicyMatcher();
  return useMemo(
    () => (matcher && senderId ? matcher.matchUser(senderId) : undefined),
    [matcher, senderId],
  );
};

export type PolicyListActions = {
  /** Adds a rule to the personal list, creating the list room the first time. */
  addRule: (entity: string, reason: string) => Promise<void>;
  removeRule: (listRoomId: string, rule: PolicyRule) => Promise<void>;
  /** Joins the list room (id or alias) and subscribes to it. */
  subscribeList: (roomIdOrAlias: string) => Promise<string>;
  /** Stops using the list; leaves its room too when asked, as Element always does. */
  unsubscribeList: (roomId: string, leave: boolean) => Promise<void>;
  /** Joins a subscribed list room this account is no longer in. */
  rejoinList: (roomId: string) => Promise<void>;
};

const ensurePersonalList = async (mx: MatrixClient): Promise<string> => {
  const { personalRoomId } = parseListSettings(readWebSettings(mx));
  if (personalRoomId) {
    const room = mx.getRoom(personalRoomId);
    if (isJoined(room)) {
      return personalRoomId;
    }
    // Invited or left: joining again works when the room still lets us in.
    try {
      await mx.joinRoom(personalRoomId);
      return personalRoomId;
    } catch {
      // Gone for good; make a new one below, as Element would if the setting were empty.
    }
  }

  const { room_id: roomId } = await mx.createRoom({
    name: PERSONAL_LIST_NAME,
    topic: PERSONAL_LIST_TOPIC,
    preset: Preset.PrivateChat,
  });
  await writeWebSettings(mx, withPersonalList(readWebSettings(mx), roomId));
  return roomId;
};

export const usePolicyListActions = (): PolicyListActions => {
  const mx = useMatrixClient();

  return useMemo<PolicyListActions>(
    () => ({
      addRule: async (entity, reason) => {
        const roomId = await ensurePersonalList(mx);
        const kind = kindOfEntity(entity);
        await mx.sendStateEvent(
          roomId,
          POLICY_RULE_TYPES[kind] as any,
          ruleContent(entity, reason) as any,
          ruleStateKey(entity),
        );
      },
      removeRule: async (listRoomId, rule) => {
        // An empty state event at the same type and key is how a rule is removed.
        await mx.sendStateEvent(listRoomId, rule.eventType as any, {} as any, rule.stateKey);
      },
      subscribeList: async (roomIdOrAlias) => {
        const room = await mx.joinRoom(roomIdOrAlias);
        await writeWebSettings(mx, withListAdded(readWebSettings(mx), room.roomId));
        return room.roomId;
      },
      unsubscribeList: async (roomId, leave) => {
        // Before the write: the rebuild it triggers must not find the list in the cache.
        forgetCachedList(mx.getUserId() ?? '', roomId);
        await writeWebSettings(mx, withListRemoved(readWebSettings(mx), roomId));
        if (leave) {
          await mx.leave(roomId);
        }
      },
      rejoinList: async (roomId) => {
        await mx.joinRoom(roomId);
      },
    }),
    [mx],
  );
};
