import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PolicyKind, PolicyRule } from './policyLists';
import {
  forgetCachedList,
  readCachedRules,
  RULES_CACHE_LIMIT,
  RULES_CACHE_PREFIX,
  writeCachedRules,
} from './policyRulesCache';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
});

const rule = (entity: string): PolicyRule => ({
  kind: PolicyKind.User,
  entity,
  recommendation: 'm.ban',
  reason: 'r',
  eventType: 'm.policy.rule.user',
  stateKey: `rule:${entity}`,
});

describe('policy rules cache', () => {
  beforeEach(() => store.clear());

  it('round-trips the rules per account', () => {
    writeCachedRules('@me:x', ['!a'], new Map([['!a', [rule('@s:x')]]]), new Map());
    expect(readCachedRules('@me:x').get('!a')).toEqual([rule('@s:x')]);
    expect(readCachedRules('@other:x').size).toBe(0);
  });

  it('keeps the cached copy of a list not loaded yet, drops unsubscribed lists', () => {
    const cached = new Map([
      ['!slow', [rule('@a:x')]],
      ['!gone', [rule('@b:x')]],
    ]);
    writeCachedRules('@me:x', ['!live', '!slow'], new Map([['!live', [rule('@c:x')]]]), cached);
    const read = readCachedRules('@me:x');
    expect([...read.keys()]).toEqual(['!live', '!slow']);
    expect(read.get('!slow')).toEqual([rule('@a:x')]);
  });

  it('caps the total number of rules', () => {
    const many = Array.from({ length: RULES_CACHE_LIMIT + 5 }, (_, i) => rule(`@u${i}:x`));
    writeCachedRules(
      '@me:x',
      ['!a', '!b'],
      new Map([
        ['!a', many],
        ['!b', [rule('@z:x')]],
      ]),
      new Map(),
    );
    const read = readCachedRules('@me:x');
    expect(read.get('!a')).toHaveLength(RULES_CACHE_LIMIT);
    expect(read.get('!b')).toEqual([]);
  });

  it('re-validates what it reads, and survives junk', () => {
    store.set(
      `${RULES_CACHE_PREFIX}@me:x`,
      JSON.stringify({
        '!a': [rule('@ok:x'), { eventType: 'm.policy.rule.user', entity: 7 }, 'x'],
      }),
    );
    expect(readCachedRules('@me:x').get('!a')).toEqual([rule('@ok:x')]);
    store.set(`${RULES_CACHE_PREFIX}@me:x`, '{broken');
    expect(readCachedRules('@me:x').size).toBe(0);
  });
});

describe('forgetCachedList', () => {
  beforeEach(() => store.clear());

  it('removes one list and keeps the others', () => {
    writeCachedRules(
      '@me:x',
      ['!a', '!b'],
      new Map([
        ['!a', [rule('@a:x')]],
        ['!b', [rule('@b:x')]],
      ]),
      new Map(),
    );
    forgetCachedList('@me:x', '!a');
    const read = readCachedRules('@me:x');
    expect([...read.keys()]).toEqual(['!b']);
    expect(read.get('!b')).toEqual([rule('@b:x')]);
  });
});
