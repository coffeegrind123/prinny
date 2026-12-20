/**
 * Custom room-list sections, stored the way Element web (1.12.21+) stores them, so a section
 * made in either client shows in the other:
 *
 *   room account data `m.tag`          { "element.io.section.<uuid>": {} }   which rooms are in it
 *   account data `im.vector.web.settings`
 *     "RoomList.CustomSectionData"     { <tag>: { tag, name, spaceId? } }   name, where it was made
 *     "RoomList.OrderedCustomSections" [ "im.vector.fake.direct", <tag>, "chats", ... ]
 *
 * `im.vector.web.settings` holds every other Element account setting too, so writes merge
 * into it and never replace it.
 *
 * A room is in at most one section. Element treats `m.favourite`, `m.lowpriority` and the
 * custom tags as mutually exclusive, and when a room carries more than one, the first in
 * display order wins: Favourite, then the custom sections in their order, then Low priority.
 * We show favourites as pins at the top of the plain list, so a favourite stays out of the
 * sections here too, and Element and Prinny agree on where every room is.
 */

export const SECTION_SETTINGS_EVENT = 'im.vector.web.settings';
export const SECTION_DATA_KEY = 'RoomList.CustomSectionData';
export const SECTION_ORDER_KEY = 'RoomList.OrderedCustomSections';

export const CUSTOM_SECTION_TAG_PREFIX = 'element.io.section.';
/** Element's synthetic tag for the plain list of rooms that are in no section. */
export const CHATS_TAG = 'chats';
/** Element's synthetic tag for its People section; kept in the order, never rendered by us. */
export const PEOPLE_TAG = 'im.vector.fake.direct';
export const FAVOURITE_TAG = 'm.favourite';
export const LOW_PRIORITY_TAG = 'm.lowpriority';

/** Element's MetaSpace.Home: the space key of a section made outside any space. */
export const HOME_SPACE_KEY = 'home-space';

export type SectionTag = `${typeof CUSTOM_SECTION_TAG_PREFIX}${string}`;

export type RoomSection = {
  tag: SectionTag;
  name: string;
  /**
   * The space the section was made in: a space room id, or an Element meta-space key.
   * Decides only where the section shows while it is empty.
   */
  spaceId?: string;
};

export type SectionData = Record<SectionTag, RoomSection>;

/** One entry of the stored order: a custom section, the plain list, or Element's People. */
export type SectionOrderEntry = SectionTag | typeof CHATS_TAG | typeof PEOPLE_TAG;

export type RoomSections = {
  data: SectionData;
  /** The stored order, cleaned: known sections only, with `chats` and People always present. */
  order: SectionOrderEntry[];
};

export const isSectionTag = (tag: unknown): tag is SectionTag =>
  typeof tag === 'string' &&
  tag.startsWith(CUSTOM_SECTION_TAG_PREFIX) &&
  tag.length > CUSTOM_SECTION_TAG_PREFIX.length;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isValidSection = (key: string, value: unknown): value is RoomSection =>
  isRecord(value) &&
  isSectionTag(value.tag) &&
  value.tag === key &&
  typeof value.name === 'string' &&
  (value.spaceId === undefined || typeof value.spaceId === 'string');

/**
 * Reads both keys out of `im.vector.web.settings`, dropping anything malformed the way
 * Element's `getCustomSectionData` and `getOrderedReorderableSections` do: entries whose key
 * and `tag` disagree, order entries naming a section that no longer exists. A section the
 * order does not mention is appended above `chats` rather than lost.
 */
export const parseSections = (content: unknown): RoomSections => {
  const settings = isRecord(content) ? content : {};

  const rawData = settings[SECTION_DATA_KEY];
  const data: SectionData = {};
  if (isRecord(rawData)) {
    Object.entries(rawData).forEach(([key, value]) => {
      if (!isValidSection(key, value)) return;
      data[value.tag] = {
        tag: value.tag,
        name: value.name,
        ...(value.spaceId !== undefined ? { spaceId: value.spaceId } : {}),
      };
    });
  }

  const rawOrder = settings[SECTION_ORDER_KEY];
  const seen = new Set<string>();
  const order: SectionOrderEntry[] = [];
  (Array.isArray(rawOrder) ? rawOrder : []).forEach((entry) => {
    if (typeof entry !== 'string' || seen.has(entry)) return;
    const known =
      entry === CHATS_TAG || entry === PEOPLE_TAG || (isSectionTag(entry) && entry in data);
    if (!known) return;
    seen.add(entry);
    order.push(entry as SectionOrderEntry);
  });

  if (!seen.has(CHATS_TAG)) order.push(CHATS_TAG);
  if (!seen.has(PEOPLE_TAG)) order.unshift(PEOPLE_TAG);

  (Object.keys(data) as SectionTag[]).forEach((tag) => {
    if (seen.has(tag)) return;
    order.splice(order.indexOf(CHATS_TAG), 0, tag);
  });

  return { data, order };
};

/** The custom sections, top to bottom. */
export const orderedSectionTags = (sections: RoomSections): SectionTag[] =>
  sections.order.filter(isSectionTag);

/**
 * Splits the sections around the plain list. Element keeps `chats` in the same order as the
 * sections, so a section can sit below it; we render those after the plain list(s).
 */
export const splitAroundChats = (
  sections: RoomSections,
): { above: SectionTag[]; below: SectionTag[] } => {
  const chatsIndex = sections.order.indexOf(CHATS_TAG);
  const above: SectionTag[] = [];
  const below: SectionTag[] = [];
  sections.order.forEach((entry, index) => {
    if (!isSectionTag(entry)) return;
    (index < chatsIndex ? above : below).push(entry);
  });
  return { above, below };
};

type TagMap = Record<string, unknown> | undefined;

/**
 * The section a room is shown in, or undefined for the plain list. A favourite is never in
 * a section (see the module comment); otherwise the first of its section tags, in section
 * order, that names a section that exists.
 */
export const sectionOfRoom = (tags: TagMap, sectionOrder: SectionTag[]): SectionTag | undefined => {
  if (!tags || tags[FAVOURITE_TAG]) return undefined;
  return sectionOrder.find((tag) => !!tags[tag]);
};

export type TagChange = { remove: string[]; add?: SectionTag };

/**
 * The `m.tag` writes that move a room into `target`, or out of every section when `target`
 * is undefined.
 *
 * Moving in removes every other custom section tag and `m.favourite` / `m.lowpriority`, as
 * Element's `tagRoom` does (it removes the one section tag it finds; a room that somehow
 * carries several would stay ambiguous, so we clear them all). Moving out removes the
 * custom tags only: the room returns to the plain list, its favourite and low-priority
 * state untouched.
 */
export const tagChangesForMove = (tags: TagMap, target: SectionTag | undefined): TagChange => {
  const present = Object.keys(tags ?? {});
  if (target === undefined) {
    return { remove: present.filter(isSectionTag) };
  }
  const remove = present.filter(
    (tag) =>
      tag !== target && (isSectionTag(tag) || tag === FAVOURITE_TAG || tag === LOW_PRIORITY_TAG),
  );
  return { remove, add: present.includes(target) ? undefined : target };
};

const withSettings = (
  content: unknown,
  data: SectionData,
  order: SectionOrderEntry[],
): Record<string, unknown> => ({
  ...(isRecord(content) ? content : {}),
  [SECTION_DATA_KEY]: data,
  [SECTION_ORDER_KEY]: order,
});

/**
 * The new `im.vector.web.settings` content with a section added just above `chats`, where
 * Element puts a new one.
 */
export const addSection = (content: unknown, section: RoomSection): Record<string, unknown> => {
  const { data, order } = parseSections(content);
  const nextOrder = order.filter((entry) => entry !== section.tag);
  nextOrder.splice(nextOrder.indexOf(CHATS_TAG), 0, section.tag);
  return withSettings(content, { ...data, [section.tag]: section }, nextOrder);
};

export const renameSection = (
  content: unknown,
  tag: SectionTag,
  name: string,
): Record<string, unknown> => {
  const { data, order } = parseSections(content);
  const section = data[tag];
  if (!section) return isRecord(content) ? content : {};
  return withSettings(content, { ...data, [tag]: { ...section, name } }, order);
};

export const removeSection = (content: unknown, tag: SectionTag): Record<string, unknown> => {
  const { data, order } = parseSections(content);
  const nextData = { ...data };
  delete nextData[tag];
  return withSettings(
    content,
    nextData,
    order.filter((entry) => entry !== tag),
  );
};

/**
 * Moves `source` next to `target` in the stored order: before it when moving up, after it
 * when moving down, as Element's `reorderSection`. `target` may be `chats`, which is how a
 * section crosses to the other side of the plain list. People is skipped: we never render it,
 * so a move should not stop on it.
 */
export const reorderSection = (
  content: unknown,
  source: SectionTag,
  target: SectionOrderEntry,
): Record<string, unknown> | undefined => {
  const { data, order } = parseSections(content);
  const from = order.indexOf(source);
  const to = order.indexOf(target);
  if (from === -1 || to === -1 || source === target || target === PEOPLE_TAG) return undefined;

  const next = order.filter((entry) => entry !== source);
  const targetIndex = next.indexOf(target);
  next.splice(from > to ? targetIndex : targetIndex + 1, 0, source);
  return withSettings(content, data, next);
};

/**
 * Puts `source` directly before or after `target`, for a section dropped on the upper or
 * lower half of another section's header.
 */
export const placeSection = (
  content: unknown,
  source: SectionTag,
  target: SectionOrderEntry,
  side: 'before' | 'after',
): Record<string, unknown> | undefined => {
  const { data, order } = parseSections(content);
  if (source === target || !order.includes(source) || !order.includes(target)) return undefined;
  const next = order.filter((entry) => entry !== source);
  const targetIndex = next.indexOf(target);
  next.splice(side === 'before' ? targetIndex : targetIndex + 1, 0, source);
  if (next.every((entry, index) => entry === order[index])) return undefined;
  return withSettings(content, data, next);
};

/**
 * The neighbour a section swaps with for "Move up" / "Move down", skipping People. Returns
 * undefined at either end.
 */
export const neighbourInOrder = (
  sections: RoomSections,
  tag: SectionTag,
  direction: 'up' | 'down',
): SectionOrderEntry | undefined => {
  const visible = sections.order.filter((entry) => entry !== PEOPLE_TAG);
  const index = visible.indexOf(tag);
  if (index === -1) return undefined;
  return visible[direction === 'up' ? index - 1 : index + 1];
};

/**
 * Whether a section with none of this view's rooms shows in the view `spaceKey`.
 *
 * Element shows an empty section in the space it was made in, so the user has somewhere to
 * drop rooms. A section made in a space does the same here, in that space only. Our Home,
 * Rooms and Direct views all stand for Element's Home, but each lists only part of it, so a
 * section made there (or in a space we no longer know) shows in them only while it is empty
 * everywhere: a Work section of rooms is not left as an empty heading on the Direct page.
 */
export const showsWhenEmpty = (
  section: RoomSection,
  spaceKey: string,
  knownSpaceIds: ReadonlySet<string>,
  roomsAnywhere: number,
): boolean => {
  const made = section.spaceId;
  const madeInSpace = made !== undefined && made.startsWith('!') && knownSpaceIds.has(made);
  if (madeInSpace) return made === spaceKey;
  return spaceKey === HOME_SPACE_KEY && roomsAnywhere === 0;
};

export const newSectionTag = (): SectionTag =>
  `${CUSTOM_SECTION_TAG_PREFIX}${window.crypto.randomUUID()}`;

/** Element caps nothing; a name past this is a paste accident and wrecks the header. */
export const MAX_SECTION_NAME_LENGTH = 100;
