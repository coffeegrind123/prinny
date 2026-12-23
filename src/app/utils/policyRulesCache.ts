import { accountStorage } from '../state/accounts';
import { parseRule, PolicyRule } from './policyLists';

/**
 * The last rules read from each list room, per account, in localStorage. Read only for a list
 * whose room the client does not have yet; replaced by the room's own state once it does.
 */
export const RULES_CACHE_PREFIX = 'app.prinny.policyRules.';
export const RULES_CACHE_LIMIT = 20000;

export const readCachedRules = (userId: string): Map<string, PolicyRule[]> => {
  try {
    const parsed: unknown = JSON.parse(accountStorage.getItem(RULES_CACHE_PREFIX + userId) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) {
      return new Map();
    }
    return new Map(
      Object.entries(parsed as Record<string, unknown>).map(([roomId, rules]) => [
        roomId,
        Array.isArray(rules)
          ? rules.flatMap((raw) => {
              const r = raw as Partial<PolicyRule>;
              const rule =
                typeof r.eventType === 'string'
                  ? parseRule(r.eventType, r.stateKey, {
                      entity: r.entity,
                      recommendation: r.recommendation,
                      reason: r.reason,
                    })
                  : undefined;
              return rule ? [rule] : [];
            })
          : [],
      ]),
    );
  } catch {
    return new Map();
  }
};

/**
 * One entry per subscribed list: live rules where the room is loaded, the cached copy where
 * it is not yet. Unsubscribed lists drop out.
 */
export const writeCachedRules = (
  userId: string,
  roomIds: string[],
  live: Map<string, PolicyRule[]>,
  cached: Map<string, PolicyRule[]>,
) => {
  if (!userId) {
    return;
  }
  const next: Record<string, PolicyRule[]> = {};
  let total = 0;
  roomIds.forEach((roomId) => {
    const rules = live.get(roomId) ?? cached.get(roomId) ?? [];
    const kept = rules.slice(0, Math.max(0, RULES_CACHE_LIMIT - total));
    total += kept.length;
    next[roomId] = kept;
  });
  try {
    accountStorage.setItem(RULES_CACHE_PREFIX + userId, JSON.stringify(next));
  } catch {
    // Storage full: startup simply waits for the rooms, as without the cache.
  }
};

/** Drops one list from the cache, when it is unsubscribed. */
export const forgetCachedList = (userId: string, roomId: string): void => {
  const cached = readCachedRules(userId);
  if (!cached.delete(roomId)) {
    return;
  }
  writeCachedRules(userId, [...cached.keys()], new Map(), cached);
};
