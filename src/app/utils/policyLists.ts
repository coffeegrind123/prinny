import { asSettingsObject } from './elementWebSettings';

/**
 * Policy lists (moderation policy lists, spec "Moderation policy lists"; Mjolnir ban lists).
 *
 * A list is a room whose state holds rules: `m.policy.rule.user|room|server` events, state key
 * free-form (Mjolnir and Element use `rule:<entity>`), content `{ entity, recommendation,
 * reason }`. `entity` is a glob (`*` any run of characters, `?` one). A rule is removed by
 * sending its state event again with empty content.
 *
 * Subscriptions are kept where Element web keeps them, in `im.vector.web.settings`:
 *   mjolnirRooms         every list room id, the personal list included
 *   mjolnirPersonalRoom  the room id of "My Ban List", the list this account writes to
 * so a list subscribed in either client is in effect in both.
 *
 * Element (1.12.36, labs `feature_mjolnir`) differs from this module in three ways, each on
 * purpose:
 * - it acts on any recommendation; the spec says to ignore ones a client does not know, so
 *   only `m.ban` (and Mjolnir's old `org.matrix.mjolnir.ban`) and the takedown of MSC4204
 *   count here;
 * - it drops rules with an empty `reason`; the spec allows them, so they count here. Rules we
 *   write always carry a reason, so Element sees them;
 * - it reads room rules but never uses them; here they sort invites (see `matchRoom`).
 */

export enum PolicyKind {
  User = 'user',
  Room = 'room',
  Server = 'server',
}

export const POLICY_RULE_TYPES: Record<PolicyKind, string> = {
  [PolicyKind.User]: 'm.policy.rule.user',
  [PolicyKind.Room]: 'm.policy.rule.room',
  [PolicyKind.Server]: 'm.policy.rule.server',
};

/**
 * Every event type a rule can arrive as, with its kind. `m.room.rule.*` is from before MSC2313
 * was renamed at the last minute; `org.matrix.mjolnir.rule.*` is what old Mjolnir wrote.
 */
export const RULE_TYPE_KINDS: ReadonlyMap<string, PolicyKind> = new Map(
  Object.values(PolicyKind).flatMap((kind) => [
    [POLICY_RULE_TYPES[kind], kind],
    [`m.room.rule.${kind}`, kind],
    [`org.matrix.mjolnir.rule.${kind}`, kind],
  ]),
);

export const ALL_RULE_TYPES: string[] = [...RULE_TYPE_KINDS.keys()];

export const RECOMMENDATION_BAN = 'm.ban';

/** Recommendations that hide what they match. */
const HIDING_RECOMMENDATIONS = new Set([
  RECOMMENDATION_BAN,
  'org.matrix.mjolnir.ban',
  'm.takedown',
  'org.matrix.msc4204.takedown',
]);

export const LISTS_SETTING_KEY = 'mjolnirRooms';
export const PERSONAL_LIST_SETTING_KEY = 'mjolnirPersonalRoom';

/** Element's names for the personal list room, so it reads the same in both clients. */
export const PERSONAL_LIST_NAME = 'My Ban List';
export const PERSONAL_LIST_TOPIC =
  "This is your list of users/servers you have blocked - don't leave the room!";

/** Element's reason for a rule added from its settings; ours when none is typed. */
export const DEFAULT_RULE_REASON = 'Ignored/Blocked';

export type PolicyRule = {
  kind: PolicyKind;
  entity: string;
  recommendation: string;
  reason: string;
  /** Needed to remove the rule: the empty state event goes to the same type and key. */
  eventType: string;
  stateKey: string;
};

export type PolicyListSettings = {
  /** Every subscribed list, the personal one included, in the stored order. */
  roomIds: string[];
  personalRoomId?: string;
};

const isRoomId = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('!') && value.length > 1;

export const parseListSettings = (content: unknown): PolicyListSettings => {
  const settings = asSettingsObject(content);
  const rawRooms = settings[LISTS_SETTING_KEY];
  const roomIds = Array.isArray(rawRooms) ? Array.from(new Set(rawRooms.filter(isRoomId))) : [];
  const personal = settings[PERSONAL_LIST_SETTING_KEY];
  return {
    roomIds,
    personalRoomId: isRoomId(personal) ? personal : undefined,
  };
};

/** The settings content with `roomId` subscribed, kept after any already there. */
export const withListAdded = (content: unknown, roomId: string): Record<string, unknown> => {
  const next = asSettingsObject(content);
  const { roomIds } = parseListSettings(content);
  next[LISTS_SETTING_KEY] = roomIds.includes(roomId) ? roomIds : [...roomIds, roomId];
  return next;
};

export const withListRemoved = (content: unknown, roomId: string): Record<string, unknown> => {
  const next = asSettingsObject(content);
  const { roomIds, personalRoomId } = parseListSettings(content);
  next[LISTS_SETTING_KEY] = roomIds.filter((id) => id !== roomId);
  if (personalRoomId === roomId) {
    next[PERSONAL_LIST_SETTING_KEY] = null;
  }
  return next;
};

/** As Element does on creating the list: the personal room first, then the others. */
export const withPersonalList = (content: unknown, roomId: string): Record<string, unknown> => {
  const next = asSettingsObject(content);
  const { roomIds } = parseListSettings(content);
  next[PERSONAL_LIST_SETTING_KEY] = roomId;
  next[LISTS_SETTING_KEY] = [roomId, ...roomIds.filter((id) => id !== roomId)];
  return next;
};

/**
 * A rule from one state event, or undefined for a removed (empty) or malformed one, or one
 * whose recommendation we do not act on.
 */
export const parseRule = (
  eventType: string,
  stateKey: string | undefined,
  content: unknown,
): PolicyRule | undefined => {
  const kind = RULE_TYPE_KINDS.get(eventType);
  if (!kind || !stateKey) {
    return undefined;
  }
  if (typeof content !== 'object' || content === null) {
    return undefined;
  }

  const { entity, recommendation, reason } = content as Record<string, unknown>;
  if (typeof entity !== 'string' || entity.length === 0) {
    return undefined;
  }
  if (typeof recommendation !== 'string' || !HIDING_RECOMMENDATIONS.has(recommendation)) {
    return undefined;
  }

  return {
    kind,
    entity,
    recommendation,
    reason: typeof reason === 'string' ? reason : '',
    eventType,
    stateKey,
  };
};

const globCache = new Map<string, RegExp>();
const GLOB_CACHE_LIMIT = 5000;

/** A Matrix glob as an anchored, case-sensitive RegExp: `*` any run, `?` one character. */
export const globToRegExp = (glob: string): RegExp => {
  const cached = globCache.get(glob);
  if (cached) {
    return cached;
  }

  const body = Array.from(glob)
    .map((char) => {
      if (char === '*') {
        return '.*';
      }
      if (char === '?') {
        return '.';
      }
      return char.replace(/[.+^${}()|[\]\\/-]/g, '\\$&');
    })
    .join('');
  const regex = new RegExp(`^${body}$`, 's');

  if (globCache.size >= GLOB_CACHE_LIMIT) {
    globCache.clear();
  }
  globCache.set(glob, regex);
  return regex;
};

export const globMatches = (glob: string, value: string): boolean => {
  if (!/[*?]/.test(glob)) {
    return glob === value;
  }
  return globToRegExp(glob).test(value);
};

/** The server part of a user id: everything after the first colon (it may carry a port). */
export const serverOfUserId = (userId: string): string | undefined => {
  const colon = userId.indexOf(':');
  if (colon < 0 || colon === userId.length - 1) {
    return undefined;
  }
  return userId.slice(colon + 1);
};

export type PolicyList = {
  roomId: string;
  rules: PolicyRule[];
};

export type PolicyMatch = {
  rule: PolicyRule;
  listRoomId: string;
};

/**
 * Lookups over every subscribed list, first match wins in list order. Exact entities (the
 * common case: a list of user ids) are a map lookup; only globs are tested one by one.
 */
export class PolicyMatcher {
  private readonly exact: Map<string, PolicyMatch>[];

  private readonly globs: PolicyMatch[][];

  public constructor(lists: PolicyList[]) {
    const kinds = Object.values(PolicyKind);
    this.exact = kinds.map(() => new Map());
    this.globs = kinds.map(() => []);

    lists.forEach((list) => {
      list.rules.forEach((rule) => {
        const index = kinds.indexOf(rule.kind);
        const match: PolicyMatch = { rule, listRoomId: list.roomId };
        if (/[*?]/.test(rule.entity)) {
          this.globs[index].push(match);
          return;
        }
        if (!this.exact[index].has(rule.entity)) {
          this.exact[index].set(rule.entity, match);
        }
      });
    });
  }

  public get empty(): boolean {
    return (
      this.exact.every((map) => map.size === 0) && this.globs.every((list) => list.length === 0)
    );
  }

  private find(kind: PolicyKind, value: string): PolicyMatch | undefined {
    const index = Object.values(PolicyKind).indexOf(kind);
    return (
      this.exact[index].get(value) ??
      this.globs[index].find((match) => globMatches(match.rule.entity, value))
    );
  }

  /** A user rule matching the user, else a server rule matching their server. */
  public matchUser(userId: string): PolicyMatch | undefined {
    const userMatch = this.find(PolicyKind.User, userId);
    if (userMatch) {
      return userMatch;
    }
    const server = serverOfUserId(userId);
    return server ? this.matchServer(server) : undefined;
  }

  public matchServer(serverName: string): PolicyMatch | undefined {
    return this.find(PolicyKind.Server, serverName);
  }

  /** A room rule matching the room id or any of the given aliases. */
  public matchRoom(roomId: string, aliases: string[] = []): PolicyMatch | undefined {
    return [roomId, ...aliases].reduce<PolicyMatch | undefined>(
      (found, value) => found ?? this.find(PolicyKind.Room, value),
      undefined,
    );
  }
}

/**
 * The kind of rule a typed entity makes, as Element decides it (`@` is a user, anything else
 * a server), plus room ids and aliases, which Element's field does not take.
 */
export const kindOfEntity = (entity: string): PolicyKind => {
  if (entity.startsWith('@')) {
    return PolicyKind.User;
  }
  if (entity.startsWith('!') || entity.startsWith('#')) {
    return PolicyKind.Room;
  }
  return PolicyKind.Server;
};

/** Why a typed entity cannot be a rule, or undefined when it can. */
export const entityProblem = (entity: string): string | undefined => {
  if (entity.length === 0) {
    return 'Enter a user ID, server name or room.';
  }
  if (/\s/.test(entity)) {
    return 'An entity cannot contain spaces.';
  }
  if (entity === '*' || /^[*?]+$/.test(entity)) {
    return 'That would match everything.';
  }
  const kind = kindOfEntity(entity);
  if (kind === PolicyKind.User && !entity.includes(':')) {
    return 'A user ID needs a server part, as in @name:example.org or @name:*.';
  }
  if (kind === PolicyKind.Room && !entity.includes(':')) {
    return 'A room ID or alias needs a server part, as in #room:example.org.';
  }
  return undefined;
};

/** State key for a rule we write, the one Mjolnir and Element use. */
export const ruleStateKey = (entity: string): string => `rule:${entity}`;

/** The content of a rule we write. Element ignores rules with an empty reason. */
export const ruleContent = (entity: string, reason: string) => ({
  entity,
  reason: reason.trim() || DEFAULT_RULE_REASON,
  recommendation: RECOMMENDATION_BAN,
});

export type RuleChange =
  | { change: 'added' | 'updated'; kind: PolicyKind; entity: string; reason: string }
  | { change: 'changed'; kind: PolicyKind; entity: string; oldEntity: string; reason: string }
  | { change: 'removed'; kind: PolicyKind; entity: string }
  | { change: 'invalid'; kind: PolicyKind };

const entityOf = (content: unknown): string | undefined => {
  if (typeof content !== 'object' || content === null) {
    return undefined;
  }
  const { entity } = content as Record<string, unknown>;
  return typeof entity === 'string' && entity.length > 0 ? entity : undefined;
};

/**
 * What a rule event did, for the timeline line, the cases Element's text distinguishes:
 * a rule added, removed (empty content), re-pointed at another entity, updated in place
 * (reason or recommendation), or an event with no usable entity. Any recommendation counts
 * here: the line describes the room's state, not what this client acts on.
 */
export const describeRuleChange = (
  eventType: string,
  content: unknown,
  prevContent: unknown,
): RuleChange | undefined => {
  const kind = RULE_TYPE_KINDS.get(eventType);
  if (!kind) {
    return undefined;
  }

  const entity = entityOf(content);
  const oldEntity = entityOf(prevContent);
  const reasonValue =
    typeof content === 'object' && content !== null
      ? (content as Record<string, unknown>).reason
      : undefined;
  const reason = typeof reasonValue === 'string' ? reasonValue : '';

  if (!entity) {
    const empty =
      typeof content !== 'object' || content === null || Object.keys(content).length === 0;
    if (empty && oldEntity) {
      return { change: 'removed', kind, entity: oldEntity };
    }
    return { change: 'invalid', kind };
  }
  if (!oldEntity) {
    return { change: 'added', kind, entity, reason };
  }
  if (oldEntity !== entity) {
    return { change: 'changed', kind, entity, oldEntity, reason };
  }
  return { change: 'updated', kind, entity, reason };
};
