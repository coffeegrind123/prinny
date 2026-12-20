import { describe, expect, it } from 'vitest';
import {
  ALL_RULE_TYPES,
  DEFAULT_RULE_REASON,
  describeRuleChange,
  entityProblem,
  globMatches,
  kindOfEntity,
  LISTS_SETTING_KEY,
  parseListSettings,
  parseRule,
  PERSONAL_LIST_SETTING_KEY,
  PolicyKind,
  PolicyMatcher,
  PolicyRule,
  ruleContent,
  ruleStateKey,
  serverOfUserId,
  withListAdded,
  withListRemoved,
  withPersonalList,
} from './policyLists';

const rule = (kind: PolicyKind, entity: string, reason = 'spam'): PolicyRule => ({
  kind,
  entity,
  recommendation: 'm.ban',
  reason,
  eventType: `m.policy.rule.${kind}`,
  stateKey: `rule:${entity}`,
});

describe('globMatches', () => {
  it('matches exactly without wildcards, case-sensitively', () => {
    expect(globMatches('@a:x.org', '@a:x.org')).toBe(true);
    expect(globMatches('@a:x.org', '@A:x.org')).toBe(false);
    expect(globMatches('@a:x.org', '@a:x.org.evil')).toBe(false);
  });

  it('treats * as any run and ? as one character, anchored at both ends', () => {
    expect(globMatches('@bot:*', '@bot:example.org')).toBe(true);
    expect(globMatches('@bot:*', '@robot:example.org')).toBe(false);
    expect(globMatches('*.evil.org', 'a.b.evil.org')).toBe(true);
    expect(globMatches('*.evil.org', 'evil.org')).toBe(false);
    expect(globMatches('@user?:x', '@user1:x')).toBe(true);
    expect(globMatches('@user?:x', '@user12:x')).toBe(false);
  });

  it('escapes regex characters in the entity', () => {
    expect(globMatches('a.b*', 'a.bc')).toBe(true);
    expect(globMatches('a.b*', 'axbc')).toBe(false);
    expect(globMatches('(x)+*', '(x)+y')).toBe(true);
    expect(globMatches('[ab]*', 'a')).toBe(false);
  });
});

describe('parseRule', () => {
  it('reads every type name, stable, legacy and old Mjolnir', () => {
    expect(ALL_RULE_TYPES).toHaveLength(9);
    expect(
      parseRule('m.room.rule.server', 'k', { entity: 'x', recommendation: 'm.ban' })?.kind,
    ).toBe(PolicyKind.Server);
    expect(
      parseRule('org.matrix.mjolnir.rule.user', 'k', {
        entity: '@a:x',
        recommendation: 'org.matrix.mjolnir.ban',
        reason: 'r',
      }),
    ).toMatchObject({ kind: PolicyKind.User, entity: '@a:x', reason: 'r' });
  });

  it('keeps a rule with no reason (Element drops it; the spec allows it)', () => {
    expect(
      parseRule('m.policy.rule.user', 'k', { entity: '@a:x', recommendation: 'm.ban' }),
    ).toMatchObject({ reason: '' });
  });

  it('counts takedowns and ignores recommendations it does not know', () => {
    const base = { entity: '@a:x' };
    expect(
      parseRule('m.policy.rule.user', 'k', { ...base, recommendation: 'm.takedown' }),
    ).toBeTruthy();
    expect(
      parseRule('m.policy.rule.user', 'k', {
        ...base,
        recommendation: 'org.matrix.msc4204.takedown',
      }),
    ).toBeTruthy();
    expect(
      parseRule('m.policy.rule.user', 'k', { ...base, recommendation: 'x.mute' }),
    ).toBeUndefined();
  });

  it('ignores removed, malformed and unknown events', () => {
    expect(parseRule('m.policy.rule.user', 'k', {})).toBeUndefined();
    expect(
      parseRule('m.policy.rule.user', '', { entity: 'x', recommendation: 'm.ban' }),
    ).toBeUndefined();
    expect(
      parseRule('m.policy.rule.user', 'k', { entity: 5, recommendation: 'm.ban' }),
    ).toBeUndefined();
    expect(
      parseRule('m.room.message', 'k', { entity: 'x', recommendation: 'm.ban' }),
    ).toBeUndefined();
  });
});

describe('PolicyMatcher', () => {
  const matcher = new PolicyMatcher([
    {
      roomId: '!one',
      rules: [rule(PolicyKind.User, '@spam:x.org'), rule(PolicyKind.Server, '*.bad')],
    },
    {
      roomId: '!two',
      rules: [
        rule(PolicyKind.User, '@spam:x.org', 'second'),
        rule(PolicyKind.User, '@bot*:*'),
        rule(PolicyKind.Room, '#evil:*'),
      ],
    },
  ]);

  it('matches a user exactly, the first list winning', () => {
    expect(matcher.matchUser('@spam:x.org')).toMatchObject({
      listRoomId: '!one',
      rule: { reason: 'spam' },
    });
    expect(matcher.matchUser('@fine:x.org')).toBeUndefined();
  });

  it('matches user globs and falls back to the user’s server', () => {
    expect(matcher.matchUser('@botty:y.org')?.listRoomId).toBe('!two');
    expect(matcher.matchUser('@anyone:very.bad')?.rule.kind).toBe(PolicyKind.Server);
    expect(matcher.matchUser('@anyone:bad')).toBeUndefined();
  });

  it('matches servers with a port as written', () => {
    const ported = new PolicyMatcher([
      { roomId: '!p', rules: [rule(PolicyKind.Server, 'h.org:8448')] },
    ]);
    expect(ported.matchUser('@a:h.org:8448')).toBeTruthy();
    expect(ported.matchUser('@a:h.org')).toBeUndefined();
  });

  it('matches rooms by id or alias', () => {
    expect(matcher.matchRoom('!r:x', ['#evil:x'])).toBeTruthy();
    expect(matcher.matchRoom('!r:x', ['#good:x'])).toBeUndefined();
    expect(matcher.matchRoom('!r:x')).toBeUndefined();
  });

  it('reports when there is nothing to match', () => {
    expect(new PolicyMatcher([]).empty).toBe(true);
    expect(new PolicyMatcher([{ roomId: '!e', rules: [] }]).empty).toBe(true);
    expect(matcher.empty).toBe(false);
  });
});

describe('list settings', () => {
  const other = { 'RoomList.CustomSectionData': { keep: true } };

  it('parses Element’s keys, dropping junk and duplicates', () => {
    expect(
      parseListSettings({
        [LISTS_SETTING_KEY]: ['!a', 'bad', 3, '!a', '!b'],
        [PERSONAL_LIST_SETTING_KEY]: '!a',
      }),
    ).toEqual({ roomIds: ['!a', '!b'], personalRoomId: '!a' });
    expect(parseListSettings(undefined)).toEqual({ roomIds: [], personalRoomId: undefined });
    expect(parseListSettings({ [PERSONAL_LIST_SETTING_KEY]: null }).personalRoomId).toBeUndefined();
  });

  it('adds and removes lists, keeping every other key', () => {
    const added = withListAdded({ ...other, [LISTS_SETTING_KEY]: ['!a'] }, '!b');
    expect(added).toEqual({ ...other, [LISTS_SETTING_KEY]: ['!a', '!b'] });
    expect(withListAdded(added, '!b')[LISTS_SETTING_KEY]).toEqual(['!a', '!b']);
    expect(withListRemoved(added, '!a')).toEqual({ ...other, [LISTS_SETTING_KEY]: ['!b'] });
  });

  it('clears the personal list when it is removed', () => {
    const content = { [LISTS_SETTING_KEY]: ['!p', '!b'], [PERSONAL_LIST_SETTING_KEY]: '!p' };
    expect(withListRemoved(content, '!p')).toEqual({
      [LISTS_SETTING_KEY]: ['!b'],
      [PERSONAL_LIST_SETTING_KEY]: null,
    });
  });

  it('puts a new personal list first, as Element does', () => {
    expect(withPersonalList({ ...other, [LISTS_SETTING_KEY]: ['!b'] }, '!p')).toEqual({
      ...other,
      [LISTS_SETTING_KEY]: ['!p', '!b'],
      [PERSONAL_LIST_SETTING_KEY]: '!p',
    });
  });
});

describe('entities', () => {
  it('classifies as Element does, plus rooms', () => {
    expect(kindOfEntity('@a:x')).toBe(PolicyKind.User);
    expect(kindOfEntity('example.org')).toBe(PolicyKind.Server);
    expect(kindOfEntity('#room:x')).toBe(PolicyKind.Room);
    expect(kindOfEntity('!id:x')).toBe(PolicyKind.Room);
  });

  it('refuses entities that are empty, spaced, match everything or lack a server', () => {
    expect(entityProblem('')).toBeTruthy();
    expect(entityProblem('a b')).toBeTruthy();
    expect(entityProblem('*')).toBeTruthy();
    expect(entityProblem('*?')).toBeTruthy();
    expect(entityProblem('@bot')).toBeTruthy();
    expect(entityProblem('#room')).toBeTruthy();
    expect(entityProblem('@bot:*')).toBeUndefined();
    expect(entityProblem('*.evil.org')).toBeUndefined();
  });

  it('writes what Element and Mjolnir write, with a reason Element will read', () => {
    expect(ruleStateKey('@a:x')).toBe('rule:@a:x');
    expect(ruleContent('@a:x', '  ')).toEqual({
      entity: '@a:x',
      reason: DEFAULT_RULE_REASON,
      recommendation: 'm.ban',
    });
    expect(ruleContent('@a:x', ' spam ').reason).toBe('spam');
  });
});

describe('serverOfUserId', () => {
  it('takes everything after the first colon', () => {
    expect(serverOfUserId('@a:x.org:8448')).toBe('x.org:8448');
    expect(serverOfUserId('@a')).toBeUndefined();
    expect(serverOfUserId('@a:')).toBeUndefined();
  });
});

describe('describeRuleChange', () => {
  const type = 'm.policy.rule.user';
  it('tells added, updated, changed, removed and invalid apart', () => {
    expect(describeRuleChange(type, { entity: '@a:x', reason: 'r' }, undefined)).toEqual({
      change: 'added',
      kind: PolicyKind.User,
      entity: '@a:x',
      reason: 'r',
    });
    expect(
      describeRuleChange(type, { entity: '@a:x', reason: 'new' }, { entity: '@a:x' }),
    ).toMatchObject({
      change: 'updated',
    });
    expect(describeRuleChange(type, { entity: '@b:x' }, { entity: '@a:x' })).toMatchObject({
      change: 'changed',
      oldEntity: '@a:x',
      entity: '@b:x',
    });
    expect(describeRuleChange(type, {}, { entity: '@a:x' })).toEqual({
      change: 'removed',
      kind: PolicyKind.User,
      entity: '@a:x',
    });
    expect(describeRuleChange(type, { reason: 'x' }, undefined)).toMatchObject({
      change: 'invalid',
    });
    expect(describeRuleChange('m.room.message', {}, undefined)).toBeUndefined();
  });
});
