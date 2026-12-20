import { RefObject, useCallback, useMemo } from 'react';
import { useAtomValue } from 'jotai';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { useHomeRooms } from '../home/useHomeRooms';
import { useDirectRooms } from '../direct/useDirectRooms';
import { archivedDirectsAtom } from '../../../state/archivedDirects';
import { mDirectAtom } from '../../../state/mDirectList';
import { getDirectRoomPath, getHomeRoomPath, getRoomsRoomPath } from '../../pathUtils';
import { getCanonicalAliasOrRoomId } from '../../../utils/matrix';
import { HOME_SPACE_KEY } from '../../../utils/roomSections';
import { RoomSectionsNav, useSectionUnreadFilter } from '../../../features/room-sections';
import type { RoomsNavBase } from './RoomsNav';

type SectionsNavProps = {
  /** Which tree room links go into; chats always link under /direct, as in DirectsNavList. */
  base: RoomsNavBase;
  showRooms: boolean;
  showDirects: boolean;
  placement: 'above' | 'below';
  scrollRef: RefObject<HTMLDivElement | null>;
};

/**
 * The custom sections of the Home, Rooms and Direct navs. A section there holds the rooms
 * and chats the view lists (archived chats stay in the archive), so a merged Home shows both.
 */
export function SectionsNav({
  base,
  showRooms,
  showDirects,
  placement,
  scrollRef,
}: SectionsNavProps) {
  const mx = useMatrixClient();
  const orphanRooms = useHomeRooms();
  const directs = useDirectRooms();
  const archivedDirects = useAtomValue(archivedDirectsAtom);
  const mDirects = useAtomValue(mDirectAtom);
  const { hideRead, filterActive } = useSectionUnreadFilter(showRooms, showDirects);

  const roomIds = useMemo(() => {
    const items: string[] = [];
    if (showRooms) items.push(...orphanRooms);
    if (showDirects) items.push(...directs.filter((roomId) => !archivedDirects.has(roomId)));
    return items;
  }, [showRooms, showDirects, orphanRooms, directs, archivedDirects]);

  const getLinkPath = useCallback(
    (roomId: string) => {
      const idOrAlias = getCanonicalAliasOrRoomId(mx, roomId);
      if (mDirects.has(roomId)) return getDirectRoomPath(idOrAlias);
      return base === 'home' ? getHomeRoomPath(idOrAlias) : getRoomsRoomPath(idOrAlias);
    },
    [mx, mDirects, base],
  );

  return (
    <RoomSectionsNav
      roomIds={roomIds}
      spaceKey={HOME_SPACE_KEY}
      placement={placement}
      scrollRef={scrollRef}
      getLinkPath={getLinkPath}
      hideRead={hideRead}
      filterActive={filterActive}
    />
  );
}
