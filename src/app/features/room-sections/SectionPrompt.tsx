import {
  ChangeEventHandler,
  FormEventHandler,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Avatar,
  Box,
  Button,
  Header,
  Icon,
  IconButton,
  Icons,
  Input,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Scroll,
  Spinner,
  Text,
  color,
  config,
} from 'folds';
import { Menu, MenuItem, MenuKind } from '../../components/menu';
import { Modal, DialogActions, DialogTitle } from '../../components/dialog';
import { FocusTrap } from '../../components/focus-trap';
import { useAtomValue } from 'jotai';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useDirects, useRooms } from '../../state/hooks/roomList';
import { allRoomsAtom } from '../../state/room-list/roomList';
import { mDirectAtom } from '../../state/mDirectList';
import {
  SearchItemStrGetter,
  useAsyncSearch,
  UseAsyncSearchOptions,
} from '../../hooks/useAsyncSearch';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { useAllJoinedRoomsSet, useGetRoom } from '../../hooks/useGetRoom';
import { factoryRoomIdByAtoZ } from '../../utils/sort';
import { VirtualTile } from '../../components/virtualizer';
import { RoomAvatar, RoomIcon } from '../../components/room-avatar';
import { getDirectRoomAvatarUrl, getRoomAvatarUrl, getRoomName } from '../../utils/room';
import { nameInitials } from '../../utils/common';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { stopPropagation } from '../../utils/keyboard';
import { useAlive } from '../../hooks/useAlive';
import { ModalFlexScroll } from '../../styles/Modal.css';
import { stripOptionalText } from '../../utils/unsafeText';
import {
  MAX_SECTION_NAME_LENGTH,
  newSectionTag,
  RoomSection,
  SectionTag,
} from '../../utils/roomSections';
import {
  useRoomSectionSettings,
  useRoomToSection,
  useSectionActions,
} from '../../hooks/useRoomSections';

const SEARCH_OPTS: UseAsyncSearchOptions = {
  limit: 1000,
  matchOptions: { contain: true },
  normalizeOptions: { ignoreWhitespace: false },
};

type SectionPromptProps = {
  /** The section being edited; omitted to create one. */
  tag?: SectionTag;
  /** Where a new section is made: a space id or `home-space`. */
  spaceKey: string;
  /** A room to start selected, when creating from a room's menu. */
  preselectedRoomId?: string;
  requestClose: () => void;
};

/**
 * Create or edit a section: its name and which rooms are in it (Element's CreateSectionDialog,
 * room picker included). A room picked here leaves any other section it was in, and stops
 * being a favourite, as in Element.
 */
export function SectionPrompt({
  tag,
  spaceKey,
  preselectedRoomId,
  requestClose,
}: SectionPromptProps) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const alive = useAlive();
  const scrollRef = useRef<HTMLDivElement>(null);
  const actions = useSectionActions();
  const sections = useRoomSectionSettings();
  const roomToSection = useRoomToSection();
  const editing = tag ? sections.data[tag] : undefined;

  const mDirects = useAtomValue(mDirectAtom);
  const rooms = useRooms(mx, allRoomsAtom, mDirects);
  const directs = useDirects(mx, allRoomsAtom, mDirects);
  const allRoomsSet = useAllJoinedRoomsSet();
  const getRoom = useGetRoom(allRoomsSet);

  // The section's rooms when the dialog opened: what Save measures added and removed
  // against, so a sync landing mid-edit does not change what it does. A new section has none;
  // the preselected room is only selected, so it is moved like any other pick.
  const [initial] = useState<Set<string>>(() => {
    if (!tag) return new Set();
    return new Set(
      Array.from(roomToSection.entries())
        .filter(([, roomTag]) => roomTag === tag)
        .map(([roomId]) => roomId),
    );
  });
  const [startSelected] = useState<Set<string>>(() => {
    const start = new Set(initial);
    if (preselectedRoomId) start.add(preselectedRoomId);
    return start;
  });
  const [selected, setSelected] = useState<Set<string>>(() => new Set(startSelected));
  const [name, setName] = useState(editing?.name ?? '');
  const createdRef = useRef<SectionTag | undefined>(undefined);

  const allItems = useMemo(() => {
    const byName = factoryRoomIdByAtoZ(mx);
    // Selected rooms first, so what is in the section is visible without scrolling.
    return [...rooms, ...directs].sort((a, b) => {
      const inA = startSelected.has(a) ? 0 : 1;
      const inB = startSelected.has(b) ? 0 : 1;
      return inA - inB || byName(a, b);
    });
  }, [mx, rooms, directs, startSelected]);

  const getRoomNameStr: SearchItemStrGetter<string> = useCallback(
    (rId) => stripOptionalText(getRoom(rId)?.name) ?? rId,
    [getRoom],
  );
  const [searchResult, searchRoom, resetSearch] = useAsyncSearch(
    allItems,
    getRoomNameStr,
    SEARCH_OPTS,
  );
  const items = searchResult ? searchResult.items : allItems;

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 5,
  });

  const handleSearchChange: ChangeEventHandler<HTMLInputElement> = (evt) => {
    const value = evt.currentTarget.value.trim();
    if (!value) {
      resetSearch();
      return;
    }
    searchRoom(value);
  };

  const toggle = (roomId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });

  const [saveState, save] = useAsyncCallback<number, Error, [string]>(
    useCallback(
      async (trimmed) => {
        const add = Array.from(selected).filter((roomId) => !initial.has(roomId));
        const remove = Array.from(initial).filter((roomId) => !selected.has(roomId));

        const target = tag ?? createdRef.current;
        if (!target) {
          const section: RoomSection = { tag: newSectionTag(), name: trimmed, spaceId: spaceKey };
          // Set before the rooms move, so the list does not call the new section "another"
          // while they do, and a retry after a room failed to move makes no second section.
          createdRef.current = section.tag;
          try {
            return (await actions.create(section, add)).length;
          } catch (err) {
            // Only the settings write throws (failed room moves are returned), so no section.
            createdRef.current = undefined;
            throw err;
          }
        }
        const currentName = sections.data[target]?.name;
        if (trimmed !== currentName) await actions.rename(target, trimmed);
        // Moving a room that is already there writes nothing, so a retry redoes only what failed.
        return (await actions.setRooms(target, add, remove)).length;
      },
      [actions, sections, initial, selected, spaceKey, tag],
    ),
  );
  const saving = saveState.status === AsyncStatus.Loading;
  const trimmedName = name.trim();

  const handleSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    if (!trimmedName || saving) return;
    save(trimmedName)
      .then((failed) => {
        if (failed === 0 && alive()) requestClose();
      })
      .catch(() => undefined);
  };

  const failedRooms = saveState.status === AsyncStatus.Success ? saveState.data : 0;

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            clickOutsideDeactivates: true,
            onDeactivate: requestClose,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Modal size="300" flexHeight>
            <Box as="form" onSubmit={handleSubmit} grow="Yes" direction="Column">
              <Header
                size="500"
                style={{ padding: config.space.S200, paddingLeft: config.space.S400 }}
              >
                <Box grow="Yes">
                  <DialogTitle size="H4">{tag ? 'Edit Section' : 'New Section'}</DialogTitle>
                </Box>
                <Box shrink="No">
                  <IconButton size="300" radii="300" onClick={requestClose} aria-label="Close">
                    <Icon src={Icons.Cross} />
                  </IconButton>
                </Box>
              </Header>

              <Box
                direction="Column"
                gap="100"
                style={{ padding: `0 ${config.space.S400} ${config.space.S200}` }}
              >
                <Text size="L400">Name</Text>
                <Input
                  aria-label="Name"
                  name="sectionName"
                  value={name}
                  onChange={(evt) => setName(evt.currentTarget.value)}
                  maxLength={MAX_SECTION_NAME_LENGTH}
                  placeholder="e.g. Work"
                  size="400"
                  variant="Background"
                  outlined
                  autoFocus
                  required
                />
                <Text size="T200" priority="300">
                  Sections are only for you. Element shows them too.
                </Text>
              </Box>

              <Box grow="Yes">
                <Scroll className={ModalFlexScroll} ref={scrollRef} size="300" hideTrack>
                  <Box
                    style={{ padding: config.space.S300, paddingRight: 0 }}
                    direction="Column"
                    gap="300"
                  >
                    <Box
                      direction="Column"
                      gap="100"
                      style={{ position: 'sticky', top: 0, zIndex: 1 }}
                    >
                      <Text size="L400">
                        {selected.size === 0 ? 'Rooms' : `Rooms (${selected.size} in this section)`}
                      </Text>
                      <Input
                        aria-label="Search rooms"
                        onChange={handleSearchChange}
                        before={<Icon size="200" src={Icons.Search} />}
                        placeholder="Search rooms"
                        size="400"
                        variant="Background"
                        outlined
                      />
                    </Box>

                    {items.length === 0 && (
                      <Text size="T300" align="Center" priority="300">
                        No match found
                      </Text>
                    )}

                    <Box style={{ position: 'relative', height: virtualizer.getTotalSize() }}>
                      {virtualizer.getVirtualItems().map((vItem) => {
                        const roomId = items[vItem.index];
                        const room = getRoom(roomId);
                        if (!room) return null;
                        const isSelected = selected.has(roomId);
                        const dm = mDirects.has(roomId);
                        const otherSection = roomToSection.get(roomId);
                        const movesFrom =
                          isSelected && otherSection && otherSection !== (tag ?? createdRef.current)
                            ? sections.data[otherSection]?.name
                            : undefined;

                        return (
                          <VirtualTile
                            virtualItem={vItem}
                            style={{ paddingBottom: config.space.S100 }}
                            ref={virtualizer.measureElement}
                            key={roomId}
                          >
                            <MenuItem
                              type="button"
                              data-room-id={roomId}
                              onClick={() => toggle(roomId)}
                              variant={isSelected ? 'Success' : 'Surface'}
                              size="400"
                              radii="400"
                              disabled={saving}
                              aria-pressed={isSelected}
                              after={isSelected ? <Icon size="100" src={Icons.Check} /> : undefined}
                              before={
                                <Avatar size="200" radii={dm ? '400' : '300'}>
                                  <RoomAvatar
                                    roomId={room.roomId}
                                    src={
                                      dm
                                        ? getDirectRoomAvatarUrl(mx, room, 96, useAuthentication)
                                        : getRoomAvatarUrl(mx, room, 96, useAuthentication)
                                    }
                                    alt={getRoomName(room)}
                                    renderFallback={() =>
                                      dm ? (
                                        <Text as="span" size="H6">
                                          {nameInitials(getRoomName(room))}
                                        </Text>
                                      ) : (
                                        <RoomIcon
                                          size="200"
                                          joinRule={room.getJoinRule()}
                                          roomType={room.getType()}
                                        />
                                      )
                                    }
                                  />
                                </Avatar>
                              }
                            >
                              <Box grow="Yes" direction="Column">
                                <Text size="T300" truncate>
                                  {getRoomName(room)}
                                </Text>
                                {movesFrom && (
                                  <Text size="T200" priority="300" truncate>
                                    Moves from {movesFrom}
                                  </Text>
                                )}
                              </Box>
                            </MenuItem>
                          </VirtualTile>
                        );
                      })}
                    </Box>
                  </Box>
                </Scroll>
              </Box>

              <Menu
                kind={MenuKind.Plain}
                variant="Surface"
                style={{
                  padding: config.space.S300,
                  borderTopWidth: config.borderWidth.B300,
                  borderRadius: 0,
                }}
              >
                <Box direction="Column" gap="200">
                  {saveState.status === AsyncStatus.Error && (
                    <Text size="T200" style={{ color: color.Critical.Main }}>
                      Could not save the section: {saveState.error.message}
                    </Text>
                  )}
                  {failedRooms > 0 && (
                    <Text size="T200" style={{ color: color.Critical.Main }}>
                      The section is saved, but {failedRooms}{' '}
                      {failedRooms === 1 ? 'room was' : 'rooms were'} not moved. Save again to
                      retry.
                    </Text>
                  )}
                  <DialogActions onCancel={requestClose}>
                    <Button
                      type="submit"
                      variant="Primary"
                      disabled={!trimmedName || saving}
                      before={
                        saving ? <Spinner fill="Solid" variant="Primary" size="200" /> : undefined
                      }
                    >
                      <Text size="B400">{tag ? 'Save' : 'Create Section'}</Text>
                    </Button>
                  </DialogActions>
                </Box>
              </Menu>
            </Box>
          </Modal>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
