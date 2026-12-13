import { useEffect, useMemo, useState } from 'react';
import { Editor } from 'slate';
import { Avatar, Icon, Icons, Text } from 'folds';
import { MatrixClient, Room, RoomMember } from 'matrix-js-sdk';

import { AutocompleteQuery } from './autocompleteQuery';
import { AutocompleteMenu } from './AutocompleteMenu';
import { AutocompleteItem } from './AutocompleteItem';
import { useAutocompleteNavigation } from './useAutocompleteNavigation';
import { RosterLoad, useRoomMembers } from '../../../hooks/useRoomMembers';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import {
  SearchItemStrGetter,
  UseAsyncSearchOptions,
  useAsyncSearch,
} from '../../../hooks/useAsyncSearch';
import { normalize } from '../../../utils/AsyncSearch';
import { createMentionElement, moveCursor, replaceWithElement, safeFocusEditor } from '../utils';
import { getMxIdLocalPart, getMxIdServer, isUserId } from '../../../utils/matrix';
import { getMemberDisplayName, getMemberSearchStr } from '../../../utils/room';
import { UserAvatar } from '../../user-avatar';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { Membership } from '../../../../types/matrix/room';

type MentionAutoCompleteHandler = (userId: string, name: string) => void;

type DirectoryUser = {
  userId: string;
  displayName?: string;
  avatarUrl?: string;
};

const MAX_MENTION_RESULTS = 20;
const DIRECTORY_SEARCH_DELAY_MS = 200;

const userIdFromQueryText = (mx: MatrixClient, text: string) =>
  isUserId(`@${text}`)
    ? `@${text}`
    : `@${text}${text.endsWith(':') ? '' : ':'}${getMxIdServer(mx.getUserId() ?? '')}`;

function UnknownMentionItem({
  userId,
  name,
  active,
  onSelect,
}: {
  userId: string;
  name: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <AutocompleteItem
      active={active}
      onSelect={onSelect}
      before={
        <Avatar size="200">
          <UserAvatar
            userId={userId}
            renderFallback={() => <Icon size="50" src={Icons.User} filled />}
          />
        </Avatar>
      }
    >
      <Text style={{ flexGrow: 1 }} size="B400">
        {name}
      </Text>
    </AutocompleteItem>
  );
}

type UserMentionAutocompleteProps = {
  room: Room;
  editor: Editor;
  query: AutocompleteQuery<string>;
  requestClose: () => void;
};

const withAllowedMembership = (member: RoomMember): boolean =>
  member.membership === Membership.Join ||
  member.membership === Membership.Invite ||
  member.membership === Membership.Knock;

const SEARCH_OPTIONS: UseAsyncSearchOptions = {
  limit: 1000,
  matchOptions: {
    contain: true,
  },
};

const mxIdToName = (mxId: string) => getMxIdLocalPart(mxId) ?? mxId;
const getRoomMemberStr: SearchItemStrGetter<RoomMember> = (m, query) =>
  getMemberSearchStr(m, query, mxIdToName);

export function UserMentionAutocomplete({
  room,
  editor,
  query,
  requestClose,
}: UserMentionAutocompleteProps) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const roomId: string = room.roomId!;
  const roomAliasOrId = room.getCanonicalAlias() || roomId;
  const members = useRoomMembers(mx, roomId, RosterLoad.LazyIfLarge);
  // In a large room the roster stays lazily loaded, so the user directory
  // stands in for the members it does not hold yet.
  const rosterComplete = room.membersLoaded();
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  // Filtered before searching: filtering the first 20 results afterwards let
  // left or banned matches crowd mentionable ones out of the list.
  const mentionableMembers = useMemo(() => members.filter(withAllowedMembership), [members]);

  const [result, search, resetSearch] = useAsyncSearch(
    mentionableMembers,
    getRoomMemberStr,
    SEARCH_OPTIONS,
  );
  // The search is async, so `result` can still be for the previous query.
  const matchingResult = result?.query === normalize(query.text) ? result.items : undefined;
  const autoCompleteMembers = (matchingResult ?? mentionableMembers).slice(0, MAX_MENTION_RESULTS);
  const directoryMatches = useMemo(() => {
    const shown = new Set(autoCompleteMembers.map((m) => m.userId));
    return directoryUsers
      .filter((u) => !shown.has(u.userId))
      .slice(0, MAX_MENTION_RESULTS - autoCompleteMembers.length);
  }, [autoCompleteMembers, directoryUsers]);

  useEffect(() => {
    if (query.text) search(query.text);
    else resetSearch();
  }, [query.text, search, resetSearch]);

  useEffect(() => {
    setDirectoryUsers([]);
    if (!query.text || query.text === 'room' || rosterComplete) return undefined;

    let disposed = false;
    const timer = window.setTimeout(() => {
      mx.searchUserDirectory({ term: query.text, limit: MAX_MENTION_RESULTS })
        .then(({ results }) => {
          if (disposed) return;
          setDirectoryUsers(
            results.map((r) => ({
              userId: r.user_id,
              displayName: r.display_name,
              avatarUrl: r.avatar_url,
            })),
          );
        })
        .catch((err) => {
          console.warn('[mentions] user directory search failed', err);
        });
    }, DIRECTORY_SEARCH_DELAY_MS);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [mx, query.text, rosterComplete]);

  const getDirectoryName = (u: DirectoryUser) =>
    u.displayName || getMxIdLocalPart(u.userId) || u.userId;

  const handleAutocomplete: MentionAutoCompleteHandler = (uId, name) => {
    const mentionEl = createMentionElement(
      uId,
      name.startsWith('@') ? name : `@${name}`,
      mx.getUserId() === uId || roomAliasOrId === uId,
    );
    replaceWithElement(editor, query.range, mentionEl);
    moveCursor(editor, true);
    safeFocusEditor(editor);
    requestClose();
  };

  const getName = (member: RoomMember) =>
    getMemberDisplayName(room, member.userId) ?? getMxIdLocalPart(member.userId) ?? member.userId;

  // Every suggestion in menu order, so the active index runs across @room, members and directory
  // users; with no match, the one suggestion is the user id typed so far.
  const unknownUserId = userIdFromQueryText(mx, query.text);
  const roomOption =
    query.text === 'room' ? [() => handleAutocomplete(roomAliasOrId, '@room')] : [];
  const noMatch = autoCompleteMembers.length === 0 && directoryMatches.length === 0;
  const options: Array<() => void> = noMatch
    ? [...roomOption, () => handleAutocomplete(unknownUserId, unknownUserId)]
    : [
        ...roomOption,
        ...autoCompleteMembers.map(
          (member) => () => handleAutocomplete(member.userId, getName(member)),
        ),
        ...directoryMatches.map(
          (user) => () => handleAutocomplete(user.userId, getDirectoryName(user)),
        ),
      ];

  const activeIndex = useAutocompleteNavigation({
    count: options.length,
    resetKey: query.text,
    accept: (index) => options[index]?.(),
  });
  const offset = roomOption.length;

  return (
    <AutocompleteMenu headerContent={<Text size="L400">Mentions</Text>} requestClose={requestClose}>
      {query.text === 'room' && (
        <UnknownMentionItem
          userId={roomAliasOrId}
          name="@room"
          active={activeIndex === 0}
          onSelect={options[0]}
        />
      )}
      {autoCompleteMembers.length === 0 && directoryMatches.length === 0 ? (
        <UnknownMentionItem
          userId={unknownUserId}
          name={unknownUserId}
          active={activeIndex === offset}
          onSelect={options[offset]}
        />
      ) : (
        [
          ...autoCompleteMembers.map((roomMember, index) => {
            const avatarMxcUrl = roomMember.getMxcAvatarUrl();
            const avatarUrl = avatarMxcUrl
              ? mx.mxcUrlToHttp(avatarMxcUrl, 32, 32, 'crop', undefined, false, useAuthentication)
              : undefined;
            return (
              <AutocompleteItem
                key={roomMember.userId}
                active={activeIndex === offset + index}
                onSelect={options[offset + index]}
                after={
                  <Text size="T200" priority="300" truncate>
                    {roomMember.userId}
                  </Text>
                }
                before={
                  <Avatar size="200">
                    <UserAvatar
                      userId={roomMember.userId}
                      src={avatarUrl ?? undefined}
                      alt={getName(roomMember)}
                      renderFallback={() => <Icon size="50" src={Icons.User} filled />}
                    />
                  </Avatar>
                }
              >
                <Text style={{ flexGrow: 1 }} size="B400" truncate>
                  {getName(roomMember)}
                </Text>
              </AutocompleteItem>
            );
          }),
          ...directoryMatches.map((directoryUser, dirIndex) => {
            const index = offset + autoCompleteMembers.length + dirIndex;
            const name = getDirectoryName(directoryUser);
            const avatarUrl = directoryUser.avatarUrl
              ? mx.mxcUrlToHttp(
                  directoryUser.avatarUrl,
                  32,
                  32,
                  'crop',
                  undefined,
                  false,
                  useAuthentication,
                )
              : undefined;
            return (
              <AutocompleteItem
                key={directoryUser.userId}
                active={activeIndex === index}
                onSelect={options[index]}
                after={
                  <Text size="T200" priority="300" truncate>
                    {directoryUser.userId}
                  </Text>
                }
                before={
                  <Avatar size="200">
                    <UserAvatar
                      userId={directoryUser.userId}
                      src={avatarUrl ?? undefined}
                      alt={name}
                      renderFallback={() => <Icon size="50" src={Icons.User} filled />}
                    />
                  </Avatar>
                }
              >
                <Text style={{ flexGrow: 1 }} size="B400" truncate>
                  {name}
                </Text>
              </AutocompleteItem>
            );
          }),
        ]
      )}
    </AutocompleteMenu>
  );
}
