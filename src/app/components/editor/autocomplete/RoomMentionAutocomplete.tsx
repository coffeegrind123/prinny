import { useCallback, useEffect, useMemo } from 'react';
import { Editor } from 'slate';
import { Avatar, Icon, Icons, Text } from 'folds';
import { JoinRule, MatrixClient, Room } from 'matrix-js-sdk';
import { useAtomValue } from 'jotai';

import { createMentionElement, moveCursor, replaceWithElement, safeFocusEditor } from '../utils';
import { getDirectRoomAvatarUrl, getRoomName } from '../../../utils/room';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { AutocompleteQuery } from './autocompleteQuery';
import { AutocompleteMenu } from './AutocompleteMenu';
import { AutocompleteItem } from './AutocompleteItem';
import { useAutocompleteNavigation } from './useAutocompleteNavigation';
import { getMxIdServer, isRoomAlias } from '../../../utils/matrix';
import { UseAsyncSearchOptions, useAsyncSearch } from '../../../hooks/useAsyncSearch';
import { mDirectAtom } from '../../../state/mDirectList';
import { allRoomsAtom } from '../../../state/room-list/roomList';
import { factoryRoomIdByActivity } from '../../../utils/sort';
import { RoomAvatar, RoomIcon } from '../../room-avatar';
import { getViaServers } from '../../../plugins/via-servers';

type MentionAutoCompleteHandler = (roomAliasOrId: string, name: string) => void;

const roomAliasFromQueryText = (mx: MatrixClient, text: string) =>
  isRoomAlias(`#${text}`)
    ? `#${text}`
    : `#${text}${text.endsWith(':') ? '' : ':'}${getMxIdServer(mx.getUserId() ?? '')}`;

function UnknownRoomMentionItem({
  roomAlias,
  active,
  onSelect,
}: {
  roomAlias: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <AutocompleteItem
      active={active}
      onSelect={onSelect}
      before={
        <Avatar size="200">
          <Icon src={Icons.Hash} size="100" />
        </Avatar>
      }
    >
      <Text style={{ flexGrow: 1 }} size="B400">
        {roomAlias}
      </Text>
    </AutocompleteItem>
  );
}

type RoomMentionAutocompleteProps = {
  roomId: string;
  editor: Editor;
  query: AutocompleteQuery<string>;
  requestClose: () => void;
};

const SEARCH_OPTIONS: UseAsyncSearchOptions = {
  matchOptions: {
    contain: true,
  },
};

export function RoomMentionAutocomplete({
  roomId,
  editor,
  query,
  requestClose,
}: RoomMentionAutocompleteProps) {
  const mx = useMatrixClient();
  const mDirects = useAtomValue(mDirectAtom);

  const joinedRooms = useAtomValue(allRoomsAtom);
  // Sort a copy: the atom's array is shared with every other reader, and the search needs a list
  // that stays the same between renders.
  const allRooms = useMemo(
    () => [...joinedRooms].sort(factoryRoomIdByActivity(mx)),
    [joinedRooms, mx],
  );

  const [result, search, resetSearch] = useAsyncSearch(
    allRooms,
    useCallback(
      (rId) => {
        const r = mx.getRoom(rId);
        if (!r) return 'Unknown Room';
        const alias = r.getCanonicalAlias();
        if (alias) return [r.name, alias];
        return r.name;
      },
      [mx],
    ),
    SEARCH_OPTIONS,
  );

  const autoCompleteRooms = (result ? result.items : allRooms)
    .slice(0, 20)
    .map((rId) => mx.getRoom(rId))
    .filter((r): r is Room => !!r);

  useEffect(() => {
    if (query.text) search(query.text);
    else resetSearch();
  }, [query.text, search, resetSearch]);

  const handleAutocomplete: MentionAutoCompleteHandler = (roomAliasOrId, name) => {
    const mentionRoom = mx.getRoom(roomAliasOrId);
    const viaServers = mentionRoom ? getViaServers(mentionRoom) : undefined;
    const mentionEl = createMentionElement(
      roomAliasOrId,
      name.startsWith('#') ? name : `#${name}`,
      roomId === roomAliasOrId || mx.getRoom(roomId)?.getCanonicalAlias() === roomAliasOrId,
      undefined,
      viaServers,
    );
    replaceWithElement(editor, query.range, mentionEl);
    moveCursor(editor, true);
    safeFocusEditor(editor);
    requestClose();
  };

  const unknownAlias = roomAliasFromQueryText(mx, query.text);
  const selectRoom = (room: Room) =>
    handleAutocomplete(room.getCanonicalAlias() ?? room.roomId, getRoomName(room));

  // With no matching room, the one suggestion is the alias typed so far.
  const accept = (index: number) => {
    if (autoCompleteRooms.length === 0) {
      handleAutocomplete(unknownAlias, unknownAlias);
      return;
    }
    const room = autoCompleteRooms[index];
    if (room) {
      selectRoom(room);
    }
  };

  const activeIndex = useAutocompleteNavigation({
    count: Math.max(autoCompleteRooms.length, 1),
    resetKey: query.text,
    accept,
  });

  return (
    <AutocompleteMenu headerContent={<Text size="L400">Rooms</Text>} requestClose={requestClose}>
      {autoCompleteRooms.length === 0 ? (
        <UnknownRoomMentionItem
          roomAlias={unknownAlias}
          active
          onSelect={() => handleAutocomplete(unknownAlias, unknownAlias)}
        />
      ) : (
        autoCompleteRooms.map((room, index) => {
          const dm = mDirects.has(room.roomId);

          return (
            <AutocompleteItem
              key={room.roomId}
              active={index === activeIndex}
              onSelect={() => selectRoom(room)}
              after={
                <Text size="T200" priority="300" truncate>
                  {room.getCanonicalAlias() ?? ''}
                </Text>
              }
              before={
                <Avatar size="200">
                  {dm ? (
                    <RoomAvatar
                      roomId={room.roomId}
                      src={getDirectRoomAvatarUrl(mx, room)}
                      alt={getRoomName(room)}
                      renderFallback={() => (
                        <RoomIcon
                          size="50"
                          joinRule={room.getJoinRule() ?? JoinRule.Restricted}
                          roomType={room.getType()}
                          filled
                        />
                      )}
                    />
                  ) : (
                    <RoomIcon size="100" joinRule={room.getJoinRule()} roomType={room.getType()} />
                  )}
                </Avatar>
              }
            >
              <Text style={{ flexGrow: 1 }} size="B400" truncate>
                {getRoomName(room)}
              </Text>
            </AutocompleteItem>
          );
        })
      )}
    </AutocompleteMenu>
  );
}
