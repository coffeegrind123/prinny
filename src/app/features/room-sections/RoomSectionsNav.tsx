import {
  DragEvent,
  MouseEventHandler,
  ReactNode,
  RefObject,
  forwardRef,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { useVirtualizer } from '@tanstack/react-virtual';
import { FocusTrap } from '../../components/focus-trap';
import {
  Box,
  Icon,
  IconButton,
  Icons,
  Line,
  PopOut,
  RectCords,
  Text,
  color,
  config,
  toRem,
} from 'folds';
import { Menu, MenuItem } from '../../components/menu';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { NavCategory, NavCategoryHeader } from '../../components/nav';
import { VirtualTile } from '../../components/virtualizer';
import { RoomNavCategoryButton, RoomNavItem } from '../room-nav';
import { roomToUnreadAtom } from '../../state/room/roomToUnread';
import { useRoomListRevision } from '../../hooks/useRoomListRevision';
import { useRoomsUnread, useRoomToUnreadWhen } from '../../state/hooks/unread';
import { UnreadBadge, UnreadBadgeCenter } from '../../components/unread-badge';
import { useSelectedRoom } from '../../hooks/router/useSelectedRoom';
import { useScrollElement } from '../../hooks/useScrollElement';
import { useScrollMargin } from '../../hooks/useScrollMargin';
import { useRoomsByActivity } from '../../hooks/useRoomsByActivity';
import { useRegisterNavRoomOrder } from '../../state/hooks/navRoomOrder';
import {
  getRoomNotificationMode,
  useRoomsNotificationPreferencesContext,
} from '../../hooks/useRoomsNotificationPreferences';
import { mDirectAtom } from '../../state/mDirectList';
import { useClosedNavCategoriesAtom } from '../../state/hooks/closedNavCategories';
import { makeNavCategoryId } from '../../state/closedNavCategories';
import { useSpaces } from '../../state/hooks/roomList';
import { allRoomsAtom } from '../../state/room-list/roomList';
import { stopPropagation } from '../../utils/keyboard';
import {
  neighbourInOrder,
  RoomSections,
  SectionTag,
  showsWhenEmpty,
  splitAroundChats,
} from '../../utils/roomSections';
import {
  useRoomSectionSettings,
  useRoomToSection,
  useSectionActions,
  useSectionsEnabled,
} from '../../hooks/useRoomSections';
import { getListDrag, startListDrag, startRoomDrag } from './roomDrag';
import { SectionPrompt } from './SectionPrompt';
import { DeleteSectionPrompt } from './DeleteSectionPrompt';

const NO_ROOMS: string[] = [];

/** The collapse key of a section in one view. */
export const sectionCategoryId = (spaceKey: string, tag: SectionTag): string =>
  makeNavCategoryId('section', spaceKey, tag);

type DropMark = 'into' | 'before' | 'after';

const dropOutline = (mark: DropMark | undefined) => {
  if (mark === 'into') {
    return {
      outline: `${config.borderWidth.B600} solid ${color.Primary.Main}`,
      borderRadius: config.radii.R400,
    };
  }
  if (mark === 'before')
    return { boxShadow: `0 -${config.borderWidth.B600} 0 ${color.Primary.Main}` };
  if (mark === 'after')
    return { boxShadow: `0 ${config.borderWidth.B600} 0 ${color.Primary.Main}` };
  return undefined;
};

/**
 * Drop handling for anything that takes a dragged room: a section (`target` its tag) or the
 * plain list (`target` undefined, which takes the room out of its section). Only rooms this
 * view lists are accepted, and only when the drop would change something.
 */
export const useRoomDropTarget = (
  target: SectionTag | undefined,
  accepts: (roomId: string) => boolean,
) => {
  const enabled = useSectionsEnabled();
  const roomToSection = useRoomToSection();
  const actions = useSectionActions();
  const [over, setOver] = useState(false);

  const droppable = (): string | undefined => {
    const drag = getListDrag();
    if (!enabled || drag?.kind !== 'room') return undefined;
    if (!accepts(drag.roomId) || roomToSection.get(drag.roomId) === target) return undefined;
    return drag.roomId;
  };

  return {
    over,
    handlers: {
      onDragOver: (evt: DragEvent<HTMLElement>) => {
        if (!droppable()) return;
        evt.preventDefault();
        evt.dataTransfer.dropEffect = 'move';
        setOver(true);
      },
      onDragLeave: (evt: DragEvent<HTMLElement>) => {
        if (evt.relatedTarget instanceof Node && evt.currentTarget.contains(evt.relatedTarget)) {
          return;
        }
        setOver(false);
      },
      onDrop: (evt: DragEvent<HTMLElement>) => {
        setOver(false);
        const roomId = droppable();
        if (!roomId) return;
        evt.preventDefault();
        // A failure leaves the room where it was, which is what the list then shows.
        actions.moveRoom(roomId, target).catch(() => undefined);
      },
    },
  };
};

/** Makes a room row draggable into sections while sections are on. */
export function SectionDraggableRoom({
  roomId,
  children,
}: {
  roomId: string;
  children: ReactNode;
}) {
  const enabled = useSectionsEnabled();
  if (!enabled) return children;
  return (
    <div draggable onDragStart={(evt) => startRoomDrag(evt, roomId)}>
      {children}
    </div>
  );
}

/**
 * The plain list's drop target: wraps a list so a room dragged out of a section and dropped
 * on it leaves the section.
 */
export function PlainListDropTarget({
  accepts,
  children,
}: {
  accepts: (roomId: string) => boolean;
  children: ReactNode;
}) {
  const { over, handlers } = useRoomDropTarget(undefined, accepts);
  return (
    <div {...handlers} style={dropOutline(over ? 'into' : undefined)}>
      {children}
    </div>
  );
}

type SectionMenuProps = {
  tag: SectionTag;
  sections: RoomSections;
  onEdit: () => void;
  onRemove: () => void;
  requestClose: () => void;
};

const SectionMenu = forwardRef<HTMLDivElement, SectionMenuProps>(
  ({ tag, sections, onEdit, onRemove, requestClose }, ref) => {
    const actions = useSectionActions();
    const up = neighbourInOrder(sections, tag, 'up');
    const down = neighbourInOrder(sections, tag, 'down');

    const move = (target: typeof up) => {
      if (!target) return;
      actions.reorder(tag, target).catch(() => undefined);
      requestClose();
    };

    return (
      <Menu ref={ref} style={{ maxWidth: toRem(200), width: '100vw' }}>
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <MenuItem
            size="300"
            radii="300"
            onClick={onEdit}
            after={<Icon size="100" src={Icons.Pencil} />}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Edit Section
            </Text>
          </MenuItem>
          <MenuItem
            size="300"
            radii="300"
            disabled={!up}
            onClick={() => move(up)}
            after={<Icon size="100" src={Icons.ArrowTop} />}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Move Up
            </Text>
          </MenuItem>
          <MenuItem
            size="300"
            radii="300"
            disabled={!down}
            onClick={() => move(down)}
            after={<Icon size="100" src={Icons.ArrowBottom} />}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Move Down
            </Text>
          </MenuItem>
        </Box>
        <Line variant="Surface" size="300" />
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <MenuItem
            size="300"
            radii="300"
            variant="Critical"
            fill="None"
            onClick={onRemove}
            after={<Icon size="100" src={Icons.Delete} />}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Remove Section
            </Text>
          </MenuItem>
        </Box>
      </Menu>
    );
  },
);

type SectionCategoryProps = {
  tag: SectionTag;
  sections: RoomSections;
  spaceKey: string;
  /** This section's rooms in this view, before the unread filter. */
  roomIds: string[];
  /** Every room in this section anywhere, for the remove dialog's count. */
  totalRooms: number;
  pool: Set<string>;
  scrollRef: RefObject<HTMLDivElement | null>;
  getLinkPath: (roomId: string) => string;
  hideRead?: (roomId: string) => boolean;
  navOrder: number;
};

function SectionCategory({
  tag,
  sections,
  spaceKey,
  roomIds,
  totalRooms,
  pool,
  scrollRef,
  getLinkPath,
  hideRead,
  navOrder,
}: SectionCategoryProps) {
  const mx = useMatrixClient();
  const actions = useSectionActions();
  const selectedRoomId = useSelectedRoom();
  const mDirects = useAtomValue(mDirectAtom);
  const notificationPreferences = useRoomsNotificationPreferencesContext();
  const [closedCategories, setClosedCategories] = useAtom(useClosedNavCategoriesAtom());
  const categoryId = sectionCategoryId(spaceKey, tag);
  const closed = closedCategories.has(categoryId);
  const roomToUnread = useRoomToUnreadWhen(!closed && !!hideRead, roomToUnreadAtom);
  useRoomListRevision(mx, roomIds);
  const unread = useRoomsUnread(roomIds, roomToUnreadAtom);

  const [menuAnchor, setMenuAnchor] = useState<RectCords>();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [headerMark, setHeaderMark] = useState<DropMark>();

  const roomDrop = useRoomDropTarget(tag, (roomId) => pool.has(roomId));

  const byActivity = useRoomsByActivity(mx, roomIds);
  const shown = useMemo(
    () =>
      byActivity.filter((roomId) => {
        if (roomId === selectedRoomId) return true;
        // A collapsed section keeps the open room visible, as a collapsed space category does.
        if (closed) return false;
        if (hideRead?.(roomId)) return roomToUnread.has(roomId);
        return true;
      }),
    [byActivity, closed, hideRead, roomToUnread, selectedRoomId],
  );

  useRegisterNavRoomOrder(navOrder, shown);

  const containerRef = useRef<HTMLDivElement>(null);
  const scrollElement = useScrollElement(scrollRef);
  const scrollMargin = useScrollMargin(scrollRef, containerRef);
  const virtualizer = useVirtualizer({
    count: shown.length,
    getItemKey: (index) => shown[index] ?? index,
    getScrollElement: () => scrollElement,
    estimateSize: () => 38,
    overscan: 10,
    scrollMargin,
  });

  const toggleClosed = () => setClosedCategories({ type: closed ? 'DELETE' : 'PUT', categoryId });

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    const cords = evt.currentTarget.getBoundingClientRect();
    setMenuAnchor((current) => (current ? undefined : cords));
  };

  // A section header takes a dragged section (reorder) or a dragged room (move into).
  const headerDragOver = (evt: DragEvent<HTMLDivElement>) => {
    const drag = getListDrag();
    if (drag?.kind === 'section') {
      if (drag.tag === tag) return;
      evt.preventDefault();
      evt.stopPropagation();
      const rect = evt.currentTarget.getBoundingClientRect();
      setHeaderMark(evt.clientY < rect.top + rect.height / 2 ? 'before' : 'after');
      return;
    }
    setHeaderMark(undefined);
  };
  const headerDrop = (evt: DragEvent<HTMLDivElement>) => {
    const drag = getListDrag();
    setHeaderMark(undefined);
    if (drag?.kind !== 'section' || drag.tag === tag) return;
    evt.preventDefault();
    evt.stopPropagation();
    const rect = evt.currentTarget.getBoundingClientRect();
    const side = evt.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    actions.place(drag.tag, tag, side).catch(() => undefined);
  };

  const name = sections.data[tag]?.name ?? '';

  return (
    <NavCategory {...roomDrop.handlers} style={dropOutline(roomDrop.over ? 'into' : undefined)}>
      {editing && (
        <SectionPrompt tag={tag} spaceKey={spaceKey} requestClose={() => setEditing(false)} />
      )}
      {removing && (
        <DeleteSectionPrompt
          tag={tag}
          name={name}
          roomCount={totalRooms}
          requestClose={() => setRemoving(false)}
        />
      )}
      <NavCategoryHeader>
        <Box
          grow="Yes"
          alignItems="Center"
          gap="100"
          draggable
          onDragStart={(evt) => {
            startListDrag({ kind: 'section', tag });
            evt.dataTransfer.effectAllowed = 'move';
            evt.dataTransfer.setData('text/plain', name);
          }}
          onDragOver={headerDragOver}
          onDragLeave={() => setHeaderMark(undefined)}
          onDrop={headerDrop}
          style={dropOutline(headerMark)}
          data-section-tag={tag}
        >
          <Box grow="Yes" style={{ minWidth: 0 }}>
            <RoomNavCategoryButton
              data-category-id={categoryId}
              onClick={toggleClosed}
              closed={closed}
              aria-expanded={!closed}
            >
              {name}
            </RoomNavCategoryButton>
          </Box>
          {closed && unread && (
            <UnreadBadgeCenter>
              <UnreadBadge highlight={unread.highlight > 0} count={unread.total} />
            </UnreadBadgeCenter>
          )}
          <IconButton
            size="300"
            radii="300"
            variant="Background"
            aria-label={`${name} section options`}
            aria-haspopup="menu"
            aria-expanded={!!menuAnchor}
            aria-pressed={!!menuAnchor}
            onClick={handleMenu}
          >
            <Icon size="50" src={Icons.HorizontalDots} />
          </IconButton>
        </Box>
      </NavCategoryHeader>
      <PopOut
        anchor={menuAnchor}
        position="Bottom"
        align="End"
        offset={4}
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              returnFocusOnDeactivate: false,
              onDeactivate: () => setMenuAnchor(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
              isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
              escapeDeactivates: stopPropagation,
            }}
          >
            <SectionMenu
              tag={tag}
              sections={sections}
              onEdit={() => {
                setMenuAnchor(undefined);
                setEditing(true);
              }}
              onRemove={() => {
                setMenuAnchor(undefined);
                setRemoving(true);
              }}
              requestClose={() => setMenuAnchor(undefined)}
            />
          </FocusTrap>
        }
      />
      {!closed && roomIds.length === 0 && (
        <Box style={{ padding: `${config.space.S100} ${config.space.S300}` }}>
          <Text size="T200" priority="300">
            Drag a room here, or pick rooms in Edit Section.
          </Text>
        </Box>
      )}
      <div ref={containerRef} style={{ position: 'relative', height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((vItem) => {
          const roomId = shown[vItem.index];
          const room = mx.getRoom(roomId);
          if (!room) return null;
          const direct = mDirects.has(roomId);
          return (
            <VirtualTile
              virtualItem={vItem}
              scrollMargin={scrollMargin}
              key={roomId}
              ref={virtualizer.measureElement}
            >
              <SectionDraggableRoom roomId={roomId}>
                <RoomNavItem
                  room={room}
                  selected={selectedRoomId === roomId}
                  showAvatar={direct}
                  direct={direct}
                  pinnable
                  linkPath={getLinkPath(roomId)}
                  notificationMode={getRoomNotificationMode(notificationPreferences, roomId)}
                />
              </SectionDraggableRoom>
            </VirtualTile>
          );
        })}
      </div>
    </NavCategory>
  );
}

export type RoomSectionsNavProps = {
  /** The rooms this view lists; a section shows only these. */
  roomIds: string[];
  /** The view: a space id, or `home-space` for Home, Rooms and Direct. */
  spaceKey: string;
  /** Sections stored above the plain list, or below it. */
  placement: 'above' | 'below';
  scrollRef: RefObject<HTMLDivElement | null>;
  getLinkPath: (roomId: string) => string;
  /**
   * Whether "show unread only" hides this room when read. While any room is filtered, a
   * section left with nothing to show is hidden, as in Element.
   */
  hideRead?: (roomId: string) => boolean;
  filterActive?: boolean;
};

/**
 * The custom sections of one view, rendered as categories next to its plain list. Renders
 * nothing while the `roomListSections` setting is off.
 */
export function RoomSectionsNav({
  roomIds,
  spaceKey,
  placement,
  scrollRef,
  getLinkPath,
  hideRead,
  filterActive,
}: RoomSectionsNavProps) {
  const mx = useMatrixClient();
  const enabled = useSectionsEnabled();
  const sections = useRoomSectionSettings();
  const roomToSection = useRoomToSection();
  const spaces = useSpaces(mx, allRoomsAtom);
  const knownSpaceIds = useMemo(() => new Set(spaces), [spaces]);
  const pool = useMemo(() => new Set(roomIds), [roomIds]);
  const roomToUnread = useRoomToUnreadWhen(!!filterActive && !!hideRead, roomToUnreadAtom);
  const selectedRoomId = useSelectedRoom();

  const tags = useMemo(() => splitAroundChats(sections)[placement], [sections, placement]);

  const bySection = useMemo(() => {
    const map = new Map<SectionTag, string[]>();
    roomIds.forEach((roomId) => {
      const tag = roomToSection.get(roomId);
      if (!tag) return;
      const list = map.get(tag);
      if (list) list.push(roomId);
      else map.set(tag, [roomId]);
    });
    return map;
  }, [roomIds, roomToSection]);

  const totals = useMemo(() => {
    const counts = new Map<SectionTag, number>();
    roomToSection.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));
    return counts;
  }, [roomToSection]);

  const visibleTags = tags.filter((tag) => {
    const inView = bySection.get(tag) ?? [];
    if (inView.length === 0) {
      return (
        !filterActive &&
        showsWhenEmpty(sections.data[tag], spaceKey, knownSpaceIds, totals.get(tag) ?? 0)
      );
    }
    if (!filterActive) return true;
    return inView.some(
      (roomId) => !hideRead?.(roomId) || roomToUnread.has(roomId) || roomId === selectedRoomId,
    );
  });

  if (!enabled || visibleTags.length === 0) return null;

  // Above the plain list (Home's rooms are 10, chats 20, a space's hierarchy 10) or below it.
  const baseOrder = placement === 'above' ? 5 : 30;

  return (
    <>
      {visibleTags.map((tag, index) => (
        <SectionCategory
          key={tag}
          tag={tag}
          sections={sections}
          spaceKey={spaceKey}
          roomIds={bySection.get(tag) ?? NO_ROOMS}
          totalRooms={totals.get(tag) ?? 0}
          pool={pool}
          scrollRef={scrollRef}
          getLinkPath={getLinkPath}
          hideRead={hideRead}
          navOrder={baseOrder + index / 100}
        />
      ))}
    </>
  );
}
