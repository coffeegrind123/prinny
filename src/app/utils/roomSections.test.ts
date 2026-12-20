import { describe, expect, it } from 'vitest';
import {
  addSection,
  CHATS_TAG,
  neighbourInOrder,
  orderedSectionTags,
  parseSections,
  placeSection,
  PEOPLE_TAG,
  removeSection,
  renameSection,
  reorderSection,
  SECTION_DATA_KEY,
  SECTION_ORDER_KEY,
  sectionOfRoom,
  SectionTag,
  showsWhenEmpty,
  splitAroundChats,
  tagChangesForMove,
} from './roomSections';

const A = 'element.io.section.a' as SectionTag;
const B = 'element.io.section.b' as SectionTag;
const C = 'element.io.section.c' as SectionTag;

const settings = (order: unknown, data: Record<string, unknown> = {}) => ({
  [SECTION_DATA_KEY]: data,
  [SECTION_ORDER_KEY]: order,
});

const sec = (tag: string, name = tag, spaceId?: string) => ({
  tag,
  name,
  ...(spaceId ? { spaceId } : {}),
});

describe('parseSections', () => {
  it('reads data and order as Element writes them', () => {
    const parsed = parseSections(
      settings([PEOPLE_TAG, A, CHATS_TAG, B], { [A]: sec(A, 'Work'), [B]: sec(B, 'Later') }),
    );
    expect(parsed.order).toEqual([PEOPLE_TAG, A, CHATS_TAG, B]);
    expect(parsed.data[A].name).toBe('Work');
  });

  it('adds People and chats when missing, as Element does', () => {
    expect(parseSections(settings([A], { [A]: sec(A) })).order).toEqual([PEOPLE_TAG, A, CHATS_TAG]);
    expect(parseSections(undefined).order).toEqual([PEOPLE_TAG, CHATS_TAG]);
  });

  it('drops malformed data, unknown and duplicate order entries', () => {
    const parsed = parseSections(
      settings([A, 'element.io.section.gone', 42, A, 'm.favourite', CHATS_TAG], {
        [A]: sec(A),
        [B]: sec(C), // key and tag disagree
        bogus: sec('bogus'),
        [C]: { tag: C, name: 7 },
      }),
    );
    expect(Object.keys(parsed.data)).toEqual([A]);
    expect(parsed.order).toEqual([PEOPLE_TAG, A, CHATS_TAG]);
  });

  it('keeps a section the order forgot, above chats', () => {
    const parsed = parseSections(settings([CHATS_TAG], { [A]: sec(A) }));
    expect(parsed.order).toEqual([PEOPLE_TAG, A, CHATS_TAG]);
  });

  it('tolerates non-object content and an array as data', () => {
    expect(parseSections('x').data).toEqual({});
    expect(parseSections({ [SECTION_DATA_KEY]: [sec(A)] }).data).toEqual({});
  });
});

describe('splitAroundChats', () => {
  it('splits custom sections around the plain list', () => {
    const parsed = parseSections(
      settings([A, PEOPLE_TAG, CHATS_TAG, B, C], { [A]: sec(A), [B]: sec(B), [C]: sec(C) }),
    );
    expect(splitAroundChats(parsed)).toEqual({ above: [A], below: [B, C] });
    expect(orderedSectionTags(parsed)).toEqual([A, B, C]);
  });
});

describe('sectionOfRoom', () => {
  it('takes the first existing section tag in section order', () => {
    expect(sectionOfRoom({ [B]: {}, [A]: {} }, [A, B])).toBe(A);
    expect(sectionOfRoom({ 'element.io.section.gone': {} }, [A, B])).toBeUndefined();
  });

  it('keeps favourites out of sections', () => {
    expect(sectionOfRoom({ 'm.favourite': {}, [A]: {} }, [A])).toBeUndefined();
  });

  it('puts a low-priority room in its section', () => {
    expect(sectionOfRoom({ 'm.lowpriority': {}, [A]: {} }, [A])).toBe(A);
  });

  it('handles no tags', () => {
    expect(sectionOfRoom(undefined, [A])).toBeUndefined();
  });
});

describe('tagChangesForMove', () => {
  it('moving in clears the other section tags, favourite and low priority', () => {
    expect(
      tagChangesForMove({ [B]: {}, 'm.favourite': {}, 'm.lowpriority': {}, 'u.work': {} }, A),
    ).toEqual({ remove: [B, 'm.favourite', 'm.lowpriority'], add: A });
  });

  it('does not re-add a tag the room has', () => {
    expect(tagChangesForMove({ [A]: {}, [B]: {} }, A)).toEqual({ remove: [B], add: undefined });
  });

  it('moving out removes only custom section tags', () => {
    expect(tagChangesForMove({ [A]: {}, 'm.lowpriority': {} }, undefined)).toEqual({
      remove: [A],
    });
  });
});

describe('section edits', () => {
  const base = {
    'RoomList.showSections': true,
    unrelated: { keep: 1 },
    ...settings([PEOPLE_TAG, A, CHATS_TAG], { [A]: sec(A, 'Work') }),
  };

  it('adds above chats and keeps every other Element setting', () => {
    const next = addSection(base, sec(B, 'Games', 'home-space') as never);
    expect(next.unrelated).toEqual({ keep: 1 });
    expect(next['RoomList.showSections']).toBe(true);
    expect(next[SECTION_ORDER_KEY]).toEqual([PEOPLE_TAG, A, B, CHATS_TAG]);
    expect((next[SECTION_DATA_KEY] as Record<string, unknown>)[B]).toEqual(
      sec(B, 'Games', 'home-space'),
    );
  });

  it('renames, and ignores an unknown tag', () => {
    const next = renameSection(base, A, 'Job');
    expect(parseSections(next).data[A].name).toBe('Job');
    expect(renameSection(base, C, 'x')).toBe(base);
  });

  it('removes from data and order', () => {
    const next = removeSection(base, A);
    expect(next[SECTION_DATA_KEY]).toEqual({});
    expect(next[SECTION_ORDER_KEY]).toEqual([PEOPLE_TAG, CHATS_TAG]);
    expect(next.unrelated).toEqual({ keep: 1 });
  });
});

describe('reorderSection', () => {
  const content = settings([PEOPLE_TAG, A, B, CHATS_TAG, C], {
    [A]: sec(A),
    [B]: sec(B),
    [C]: sec(C),
  });
  const order = (c: unknown) => parseSections(c).order;

  it('inserts before the target when moving up, after it when moving down', () => {
    expect(order(reorderSection(content, B, A))).toEqual([PEOPLE_TAG, B, A, CHATS_TAG, C]);
    expect(order(reorderSection(content, A, B))).toEqual([PEOPLE_TAG, B, A, CHATS_TAG, C]);
    expect(order(reorderSection(content, A, C))).toEqual([PEOPLE_TAG, B, CHATS_TAG, C, A]);
  });

  it('crosses the plain list by targeting chats', () => {
    expect(order(reorderSection(content, B, CHATS_TAG))).toEqual([PEOPLE_TAG, A, CHATS_TAG, B, C]);
    expect(order(reorderSection(content, C, CHATS_TAG))).toEqual([PEOPLE_TAG, A, B, C, CHATS_TAG]);
  });

  it('refuses unknown tags, itself and People', () => {
    expect(reorderSection(content, A, A)).toBeUndefined();
    expect(reorderSection(content, A, PEOPLE_TAG)).toBeUndefined();
    expect(reorderSection(content, 'element.io.section.x' as SectionTag, A)).toBeUndefined();
  });

  it('finds neighbours skipping People', () => {
    const parsed = parseSections(content);
    expect(neighbourInOrder(parsed, A, 'up')).toBeUndefined();
    expect(neighbourInOrder(parsed, A, 'down')).toBe(B);
    expect(neighbourInOrder(parsed, B, 'down')).toBe(CHATS_TAG);
    expect(neighbourInOrder(parsed, C, 'up')).toBe(CHATS_TAG);
    expect(neighbourInOrder(parsed, C, 'down')).toBeUndefined();
  });
});

describe('showsWhenEmpty', () => {
  const spaces = new Set(['!space:hs']);

  it('shows a Home-made section in the home views while it is empty everywhere', () => {
    const home = sec(A, 'x', 'home-space') as never;
    expect(showsWhenEmpty(home, 'home-space', spaces, 0)).toBe(true);
    expect(showsWhenEmpty(sec(A) as never, 'home-space', spaces, 0)).toBe(true);
    expect(showsWhenEmpty(home, 'home-space', spaces, 2)).toBe(false);
    expect(showsWhenEmpty(home, '!space:hs', spaces, 0)).toBe(false);
  });

  it('shows a space-made section in that space only, rooms elsewhere or not', () => {
    const s = sec(A, 'x', '!space:hs') as never;
    expect(showsWhenEmpty(s, '!space:hs', spaces, 3)).toBe(true);
    expect(showsWhenEmpty(s, '!other:hs', spaces, 0)).toBe(false);
    expect(showsWhenEmpty(s, 'home-space', spaces, 0)).toBe(false);
  });

  it('falls back to Home for a space we no longer know', () => {
    expect(showsWhenEmpty(sec(A, 'x', '!left:hs') as never, 'home-space', spaces, 0)).toBe(true);
  });
});

describe('placeSection', () => {
  const content = settings([PEOPLE_TAG, A, B, CHATS_TAG, C], {
    [A]: sec(A),
    [B]: sec(B),
    [C]: sec(C),
  });
  const order = (c: unknown) => parseSections(c).order;

  it('places before or after the target, from either direction', () => {
    expect(order(placeSection(content, C, A, 'before'))).toEqual([PEOPLE_TAG, C, A, B, CHATS_TAG]);
    expect(order(placeSection(content, C, A, 'after'))).toEqual([PEOPLE_TAG, A, C, B, CHATS_TAG]);
    expect(order(placeSection(content, A, C, 'before'))).toEqual([PEOPLE_TAG, B, CHATS_TAG, A, C]);
  });

  it('returns undefined when nothing would change', () => {
    expect(placeSection(content, A, B, 'before')).toBeUndefined();
    expect(placeSection(content, B, A, 'after')).toBeUndefined();
    expect(placeSection(content, A, A, 'after')).toBeUndefined();
  });
});
