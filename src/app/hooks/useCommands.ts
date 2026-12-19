import {
  Direction,
  EventTimeline,
  IContextResponse,
  MatrixClient,
  Method,
  MsgType,
  Preset,
  Room,
  RoomMember,
  Visibility,
} from 'matrix-js-sdk';
import { RoomServerAclEventContent } from 'matrix-js-sdk/lib/types';
import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  addRoomIdToMDirect,
  getDMRoomFor,
  guessDmRoomUserId,
  isRoomAlias,
  isRoomId,
  isServerName,
  isUserId,
  rateLimitedActions,
  removeRoomIdFromMDirect,
} from '../utils/matrix';
import { useRoomNavigate } from './useRoomNavigate';
import { useOpenUserRoomProfile } from '../state/hooks/userRoomProfile';
import { Membership, StateEvent } from '../../types/matrix/room';
import { getStateEvent } from '../utils/room';
import { splitWithSpace } from '../utils/common';
import { createRoomEncryptionState } from '../components/create-room';
import { leaveRoomExplicitly } from '../state/leftRooms';
import { getChosenPresence, saveStatusMessage } from '../state/ownPresence';
import { splitLeadingEmoji } from '../utils/profileStatus';
import { getDirectRoomPath } from '../pages/pathUtils';
import { parseJumpDate, parseMsgArgs, parseVerifyArgs } from '../utils/commandArgs';
import { useOpenRoomSettings } from '../state/hooks/roomSettings';
import { RoomSettingsPage } from '../state/roomSettings';
import { useSpaceOptionally } from './useSpace';
import { useCallEmbed } from './useCallEmbed';
import { usePowerLevels } from './usePowerLevels';
import { useRoomCreators } from './useRoomCreators';
import { useRoomPermissions } from './useRoomPermissions';
import { checkWidgetUrl } from '../plugins/widget/widgetUrl';
import { WIDGET_STATE_TYPE, addRoomWidget, readWidgetUrlInput } from '../plugins/widget/roomWidget';

export const SHRUG = '¯\\_(ツ)_/¯';
export const TABLEFLIP = '(╯°□°)╯︵ ┻━┻';
export const UNFLIP = '┬─┬ノ( º_ºノ)';

const FLAG_PAT = '(?:^|\\s)-(\\w+)\\b';
const FLAG_REG = new RegExp(FLAG_PAT);
const FLAG_REG_G = new RegExp(FLAG_PAT, 'g');

export const splitPayloadContentAndFlags = (payload: string): [string, string | undefined] => {
  const flagMatch = payload.match(FLAG_REG);

  if (!flagMatch) {
    return [payload, undefined];
  }
  const content = payload.slice(0, flagMatch.index);
  const flags = payload.slice(flagMatch.index);

  return [content, flags];
};

export const parseFlags = (flags: string | undefined): Record<string, string | undefined> => {
  const result: Record<string, string> = {};
  if (!flags) return result;

  const matches: { key: string; index: number; match: string }[] = [];

  for (let match = FLAG_REG_G.exec(flags); match !== null; match = FLAG_REG_G.exec(flags)) {
    matches.push({ key: match[1], index: match.index, match: match[0] });
  }

  for (let i = 0; i < matches.length; i += 1) {
    const { key, match } = matches[i];
    const start = matches[i].index + match.length;
    const end = i + 1 < matches.length ? matches[i + 1].index : flags.length;
    const value = flags.slice(start, end).trim();
    result[key] = value;
  }

  return result;
};

export const parseUsers = (payload: string): string[] => {
  const users: string[] = [];

  splitWithSpace(payload).forEach((item) => {
    if (isUserId(item)) {
      users.push(item);
    }
  });

  return users;
};

export const parseServers = (payload: string): string[] => {
  const servers: string[] = [];

  splitWithSpace(payload).forEach((item) => {
    if (isServerName(item)) {
      servers.push(item);
    }
  });

  return servers;
};

const getServerMembers = (room: Room, server: string): RoomMember[] => {
  const members: RoomMember[] = room
    .getMembers()
    .filter((member) => member.userId.endsWith(`:${server}`));

  return members;
};

export const parseTimestampFlag = (input: string): number | undefined => {
  const match = input.match(/^(\d+(?:\.\d+)?)([dhms])$/); // supports floats like 1.5d

  if (!match) {
    return undefined;
  }

  const value = parseFloat(match[1]); // supports decimal values
  const unit = match[2];

  const now = Date.now(); // in milliseconds
  let delta: number;

  switch (unit) {
    case 'd':
      delta = value * 24 * 60 * 60 * 1000;
      break;
    case 'h':
      delta = value * 60 * 60 * 1000;
      break;
    case 'm':
      delta = value * 60 * 1000;
      break;
    case 's':
      delta = value * 1000;
      break;
    default:
      return undefined;
  }

  const timestamp = now - delta;
  return timestamp;
};

export type CommandExe = (payload: string) => Promise<void>;

/**
 * Groups for the /help list. Element's categories, with calls named for what
 * they are rather than Element's "Other".
 */
export enum CommandCategory {
  Messages = 'Messages',
  Actions = 'Actions',
  Admin = 'Admin',
  Advanced = 'Advanced',
  Effects = 'Effects',
  Calls = 'Calls',
}

/** Dialogs a command opens. The composer supplies them; the autocomplete menu has none. */
export type CommandPrompts = {
  help: () => void;
  verify: (deviceId: string, fingerprint: string) => void;
};

export enum Command {
  Me = 'me',
  Notice = 'notice',
  Shrug = 'shrug',
  StartDm = 'startdm',
  Join = 'join',
  Leave = 'leave',
  Invite = 'invite',
  DisInvite = 'disinvite',
  Kick = 'kick',
  Ban = 'ban',
  UnBan = 'unban',
  Ignore = 'ignore',
  UnIgnore = 'unignore',
  MyRoomNick = 'myroomnick',
  MyRoomAvatar = 'myroomavatar',
  ConvertToDm = 'converttodm',
  ConvertToRoom = 'converttoroom',
  TableFlip = 'tableflip',
  UnFlip = 'unflip',
  Delete = 'delete',
  Acl = 'acl',
  Nick = 'nick',
  Status = 'status',
  MyAvatar = 'myavatar',
  Topic = 'topic',
  RoomName = 'roomname',
  RoomAvatar = 'roomavatar',
  Query = 'query',
  Whois = 'whois',
  UpgradeRoom = 'upgraderoom',
  DiscardSession = 'discardsession',
  Help = 'help',
  Msg = 'msg',
  JumpToDate = 'jumptodate',
  Verify = 'verify',
  DevTools = 'devtools',
  AddWidget = 'addwidget',
  HoldCall = 'holdcall',
  UnholdCall = 'unholdcall',
  // Handled by the composer rather than here — they either change how the
  // typed text is turned into event content, or open a prompt, so there is
  // nothing for `exe` to do.
  Poll = 'poll',
  Location = 'location',
  Rainbow = 'rainbow',
  RainbowMe = 'rainbowme',
  Plain = 'plain',
  Html = 'html',
  Spoiler = 'spoiler',
  Confetti = 'confetti',
  Fireworks = 'fireworks',
  Snowfall = 'snowfall',
  Rainfall = 'rainfall',
  Hearts = 'hearts',
}

export type CommandContent = {
  name: string;
  description: string;
  category: CommandCategory;
  /** Usage hint shown after the name, e.g. `<user-id> [<message>]`. */
  args?: string;
  /**
   * Checks the arguments before anything happens. A message here is shown to
   * the user and the composer keeps what they typed, so a typo costs nothing.
   */
  validate?: (payload: string) => string | undefined;
  exe: CommandExe;
};

export type CommandRecord = Record<Command, CommandContent>;

export const useCommands = (
  mx: MatrixClient,
  room: Room,
  prompts?: CommandPrompts,
): CommandRecord => {
  const { navigateRoom } = useRoomNavigate();
  const navigate = useNavigate();
  const openUserProfile = useOpenUserRoomProfile();
  const openRoomSettings = useOpenRoomSettings();
  const space = useSpaceOptionally();
  const callEmbed = useCallEmbed();
  const powerLevels = usePowerLevels(room);
  const creators = useRoomCreators(room);
  const permissions = useRoomPermissions(creators, powerLevels);

  const openDm = useCallback(
    async (userId: string): Promise<string> => {
      const dmRoomId = getDMRoomFor(mx, userId)?.roomId;
      if (dmRoomId) {
        navigateRoom(dmRoomId);
        return dmRoomId;
      }
      const result = await mx.createRoom({
        is_direct: true,
        invite: [userId],
        visibility: Visibility.Private,
        preset: Preset.TrustedPrivateChat,
        initial_state: [createRoomEncryptionState()],
      });
      addRoomIdToMDirect(mx, result.room_id, userId);
      navigate(getDirectRoomPath(result.room_id));
      return result.room_id;
    },
    [mx, navigateRoom, navigate],
  );

  // The call in this room, if we are in it. Element's hold works on its
  // legacy 1:1 calls; ours are Element Call, so hold acts on its controls.
  const roomCall = callEmbed?.roomId === room.roomId && callEmbed.joined ? callEmbed : undefined;

  const commands: CommandRecord = useMemo(
    () => ({
      [Command.Me]: {
        name: Command.Me,
        category: CommandCategory.Messages,
        description: 'Send action message',
        exe: async () => undefined,
      },
      [Command.Notice]: {
        name: Command.Notice,
        category: CommandCategory.Messages,
        description: 'Send notice message',
        exe: async () => undefined,
      },
      [Command.Shrug]: {
        name: Command.Shrug,
        category: CommandCategory.Messages,
        description: 'Send ¯\\_(ツ)_/¯ as message',
        exe: async () => undefined,
      },
      [Command.TableFlip]: {
        name: Command.TableFlip,
        category: CommandCategory.Messages,
        description: `Send ${TABLEFLIP} as message`,
        exe: async () => undefined,
      },
      [Command.UnFlip]: {
        name: Command.UnFlip,
        category: CommandCategory.Messages,
        description: `Send ${UNFLIP} as message`,
        exe: async () => undefined,
      },
      [Command.StartDm]: {
        name: Command.StartDm,
        category: CommandCategory.Actions,
        description: 'Start direct message with user. Example: /startdm userId1',
        exe: async (payload) => {
          const rawIds = splitWithSpace(payload);
          const userIds = rawIds.filter((id) => isUserId(id) && id !== mx.getSafeUserId());
          if (userIds.length === 0) return;
          if (userIds.length === 1) {
            const dmRoomId = getDMRoomFor(mx, userIds[0])?.roomId;
            if (dmRoomId) {
              navigateRoom(dmRoomId);
              return;
            }
          }
          const result = await mx.createRoom({
            is_direct: true,
            invite: userIds,
            visibility: Visibility.Private,
            preset: Preset.TrustedPrivateChat,
            initial_state: [createRoomEncryptionState()],
          });
          addRoomIdToMDirect(mx, result.room_id, userIds[0]);
          // Straight to Direct, as Create Chat does: until sync brings back
          // the m.direct update, navigateRoom would file the new room under
          // Home and show a join preview for a room we are already in.
          navigate(getDirectRoomPath(result.room_id));
        },
      },
      [Command.Join]: {
        name: Command.Join,
        category: CommandCategory.Actions,
        description: 'Join room with address. Example: /join address1 address2',
        exe: async (payload) => {
          const rawIds = splitWithSpace(payload);
          const roomIdOrAliases = rawIds.filter(
            (idOrAlias) => isRoomId(idOrAlias) || isRoomAlias(idOrAlias),
          );
          roomIdOrAliases.forEach(async (idOrAlias) => {
            await mx.joinRoom(idOrAlias);
          });
        },
      },
      [Command.Leave]: {
        name: Command.Leave,
        category: CommandCategory.Actions,
        description: 'Leave current room.',
        exe: async (payload) => {
          if (payload.trim() === '') {
            leaveRoomExplicitly(mx, room.roomId);
            return;
          }
          const rawIds = splitWithSpace(payload);
          const roomIds = rawIds.filter((id) => isRoomId(id));
          roomIds.forEach((id) => leaveRoomExplicitly(mx, id));
        },
      },
      [Command.Invite]: {
        name: Command.Invite,
        category: CommandCategory.Admin,
        description: 'Invite user to room. Example: /invite userId1 userId2 [-r reason]',
        exe: async (payload) => {
          const [content, flags] = splitPayloadContentAndFlags(payload);
          const users = parseUsers(content);
          const flagToContent = parseFlags(flags);
          const reason = flagToContent.r;
          users.map((id) => mx.invite(room.roomId, id, reason));
        },
      },
      [Command.DisInvite]: {
        name: Command.DisInvite,
        category: CommandCategory.Admin,
        description: 'Disinvite user to room. Example: /disinvite userId1 userId2 [-r reason]',
        exe: async (payload) => {
          const [content, flags] = splitPayloadContentAndFlags(payload);
          const users = parseUsers(content);
          const flagToContent = parseFlags(flags);
          const reason = flagToContent.r;
          users.map((id) => mx.kick(room.roomId, id, reason));
        },
      },
      [Command.Kick]: {
        name: Command.Kick,
        category: CommandCategory.Admin,
        description: 'Kick user from room. Example: /kick userId1 userId2 servername [-r reason]',
        exe: async (payload) => {
          const [content, flags] = splitPayloadContentAndFlags(payload);
          const users = parseUsers(content);
          const servers = parseServers(content);
          const flagToContent = parseFlags(flags);
          const reason = flagToContent.r;

          const serverMembers = servers?.flatMap((server) => getServerMembers(room, server));
          const serverUsers = serverMembers
            ?.filter((m) => m.membership !== Membership.Ban)
            .map((m) => m.userId);

          if (Array.isArray(serverUsers)) {
            serverUsers.forEach((user) => {
              if (!users.includes(user)) users.push(user);
            });
          }

          rateLimitedActions(users, (id) => mx.kick(room.roomId, id, reason));
        },
      },
      [Command.Ban]: {
        name: Command.Ban,
        category: CommandCategory.Admin,
        description: 'Ban user from room. Example: /ban userId1 userId2 servername [-r reason]',
        exe: async (payload) => {
          const [content, flags] = splitPayloadContentAndFlags(payload);
          const users = parseUsers(content);
          const servers = parseServers(content);
          const flagToContent = parseFlags(flags);
          const reason = flagToContent.r;

          const serverMembers = servers?.flatMap((server) => getServerMembers(room, server));
          const serverUsers = serverMembers?.map((m) => m.userId);

          if (Array.isArray(serverUsers)) {
            serverUsers.forEach((user) => {
              if (!users.includes(user)) users.push(user);
            });
          }

          rateLimitedActions(users, (id) => mx.ban(room.roomId, id, reason));
        },
      },
      [Command.UnBan]: {
        name: Command.UnBan,
        category: CommandCategory.Admin,
        description: 'Unban user from room. Example: /unban userId1 userId2',
        exe: async (payload) => {
          const rawIds = splitWithSpace(payload);
          const users = rawIds.filter((id) => isUserId(id));
          users.map((id) => mx.unban(room.roomId, id));
        },
      },
      [Command.Ignore]: {
        name: Command.Ignore,
        category: CommandCategory.Actions,
        description: 'Ignore user. Example: /ignore userId1 userId2',
        exe: async (payload) => {
          const rawIds = splitWithSpace(payload);
          const userIds = rawIds.filter((id) => isUserId(id));
          if (userIds.length > 0) {
            let ignoredUsers = mx.getIgnoredUsers().concat(userIds);
            ignoredUsers = [...new Set(ignoredUsers)];
            await mx.setIgnoredUsers(ignoredUsers);
          }
        },
      },
      [Command.UnIgnore]: {
        name: Command.UnIgnore,
        category: CommandCategory.Actions,
        description: 'Unignore user. Example: /unignore userId1 userId2',
        exe: async (payload) => {
          const rawIds = splitWithSpace(payload);
          const userIds = rawIds.filter((id) => isUserId(id));
          if (userIds.length > 0) {
            const ignoredUsers = mx.getIgnoredUsers();
            await mx.setIgnoredUsers(ignoredUsers.filter((id) => !userIds.includes(id)));
          }
        },
      },
      [Command.MyRoomNick]: {
        name: Command.MyRoomNick,
        category: CommandCategory.Actions,
        description: 'Change nick in current room.',
        exe: async (payload) => {
          const nick = payload.trim();
          if (nick === '') return;
          const mEvent = room
            .getLiveTimeline()
            .getState(EventTimeline.FORWARDS)
            ?.getStateEvents(StateEvent.RoomMember, mx.getSafeUserId());
          const content = mEvent?.getContent();
          if (!content) return;
          await mx.sendStateEvent(
            room.roomId,
            StateEvent.RoomMember as any,
            {
              ...content,
              displayname: nick,
            },
            mx.getSafeUserId(),
          );
        },
      },
      [Command.MyRoomAvatar]: {
        name: Command.MyRoomAvatar,
        category: CommandCategory.Actions,
        description: 'Change profile picture in current room. Example /myroomavatar mxc://xyzabc',
        exe: async (payload) => {
          if (payload.match(/^mxc:\/\/\S+$/)) {
            const mEvent = room
              .getLiveTimeline()
              .getState(EventTimeline.FORWARDS)
              ?.getStateEvents(StateEvent.RoomMember, mx.getSafeUserId());
            const content = mEvent?.getContent();
            if (!content) return;
            await mx.sendStateEvent(
              room.roomId,
              StateEvent.RoomMember as any,
              {
                ...content,
                avatar_url: payload,
              },
              mx.getSafeUserId(),
            );
          }
        },
      },
      [Command.ConvertToDm]: {
        name: Command.ConvertToDm,
        category: CommandCategory.Actions,
        description: 'Convert room to direct message',
        exe: async () => {
          const dmUserId = guessDmRoomUserId(room, mx.getSafeUserId());
          await addRoomIdToMDirect(mx, room.roomId, dmUserId);
        },
      },
      [Command.ConvertToRoom]: {
        name: Command.ConvertToRoom,
        category: CommandCategory.Actions,
        description: 'Convert direct message to room',
        exe: async () => {
          await removeRoomIdFromMDirect(mx, room.roomId);
        },
      },
      [Command.Delete]: {
        name: Command.Delete,
        category: CommandCategory.Admin,
        description:
          'Delete messages from users. Example: /delete userId1 servername -past 1d|2h|5m|30s [-t m.room.message] [-r spam]',
        exe: async (payload) => {
          const [content, flags] = splitPayloadContentAndFlags(payload);
          const users = parseUsers(content);
          const servers = parseServers(content);

          const flagToContent = parseFlags(flags);
          const reason = flagToContent.r;
          const pastContent = flagToContent.past ?? '';
          const msgTypeContent = flagToContent.t;
          const messageTypes: string[] = msgTypeContent ? splitWithSpace(msgTypeContent) : [];

          const ts = parseTimestampFlag(pastContent);
          if (!ts) return;

          const serverMembers = servers?.flatMap((server) => getServerMembers(room, server));
          const serverUsers = serverMembers?.map((m) => m.userId);

          if (Array.isArray(serverUsers)) {
            serverUsers.forEach((user) => {
              if (!users.includes(user)) users.push(user);
            });
          }

          const result = await mx.timestampToEvent(room.roomId, ts, Direction.Forward);
          const startEventId = result.event_id;

          const path = `/rooms/${encodeURIComponent(room.roomId)}/context/${encodeURIComponent(
            startEventId,
          )}`;
          const eventContext = await mx.http.authedRequest<IContextResponse>(Method.Get, path, {
            limit: 0,
          });

          let token: string | undefined = eventContext.start;
          while (token) {
            // eslint-disable-next-line no-await-in-loop
            const response = await mx.createMessagesRequest(
              room.roomId,
              token,
              20,
              Direction.Forward,
              undefined,
            );
            const { end, chunk } = response;
            // remove until the latest event;
            token = end;

            const eventsToDelete = chunk.filter(
              (roomEvent) =>
                (messageTypes.length > 0 ? messageTypes.includes(roomEvent.type) : true) &&
                users.includes(roomEvent.sender) &&
                roomEvent.unsigned?.redacted_because === undefined,
            );

            const eventIds = eventsToDelete.map((roomEvent) => roomEvent.event_id);

            // eslint-disable-next-line no-await-in-loop
            await rateLimitedActions(eventIds, (eventId) =>
              mx.redactEvent(room.roomId, eventId, undefined, { reason }),
            );
          }
        },
      },
      [Command.Acl]: {
        name: Command.Acl,
        category: CommandCategory.Admin,
        description:
          'Manage server access control list. Example /acl [-a servername1] [-d servername2] [-ra servername1] [-rd servername2]',
        exe: async (payload) => {
          const [, flags] = splitPayloadContentAndFlags(payload);

          const flagToContent = parseFlags(flags);
          const allowFlag = flagToContent.a;
          const denyFlag = flagToContent.d;
          const removeAllowFlag = flagToContent.ra;
          const removeDenyFlag = flagToContent.rd;

          const allowList = allowFlag ? splitWithSpace(allowFlag) : [];
          const denyList = denyFlag ? splitWithSpace(denyFlag) : [];
          const removeAllowList = removeAllowFlag ? splitWithSpace(removeAllowFlag) : [];
          const removeDenyList = removeDenyFlag ? splitWithSpace(removeDenyFlag) : [];

          const serverAcl = getStateEvent(
            room,
            StateEvent.RoomServerAcl,
          )?.getContent<RoomServerAclEventContent>();

          const aclContent: RoomServerAclEventContent = {
            allow: serverAcl?.allow ? [...serverAcl.allow] : [],
            allow_ip_literals: serverAcl?.allow_ip_literals,
            deny: serverAcl?.deny ? [...serverAcl.deny] : [],
          };

          allowList.forEach((servername) => {
            if (!Array.isArray(aclContent.allow) || aclContent.allow.includes(servername)) return;
            aclContent.allow.push(servername);
          });
          denyList.forEach((servername) => {
            if (!Array.isArray(aclContent.deny) || aclContent.deny.includes(servername)) return;
            aclContent.deny.push(servername);
          });

          aclContent.allow = aclContent.allow?.filter(
            (servername) => !removeAllowList.includes(servername),
          );
          aclContent.deny = aclContent.deny?.filter(
            (servername) => !removeDenyList.includes(servername),
          );

          aclContent.allow?.sort();
          aclContent.deny?.sort();

          await mx.sendStateEvent(room.roomId, StateEvent.RoomServerAcl as any, aclContent);
        },
      },
      [Command.Nick]: {
        name: Command.Nick,
        category: CommandCategory.Actions,
        description: 'Change your display name everywhere. Example: /nick Alice',
        exe: async (payload) => {
          const nick = payload.trim();
          if (nick === '') return;
          await mx.setDisplayName(nick);
        },
      },
      [Command.Status]: {
        name: Command.Status,
        category: CommandCategory.Actions,
        description:
          'Set your status message, shown to everyone wherever you appear. Start it with an emoji to set that too. Run it with nothing after it to clear. Example: /status 🍜 Out for lunch',
        exe: async (payload) => {
          // "🍜 Out for lunch": the leading emoji becomes the status emoji
          // (MSC4426). Without one, the previously chosen emoji is kept.
          const { emoji, text: status } = splitLeadingEmoji(payload);
          // Your account-wide status, NOT the room topic — this is the same
          // field as Settings > Account > Status, and it follows you into every
          // room and every client.
          //
          // `presence` is sent alongside it because the API replaces the whole
          // presence state rather than merging into it: posting only a status
          // message would quietly reset an `unavailable` back to `online`. It is the presence
          // this account chose, not the server's view: another device timing out reports
          // `offline`, and saving with that would make this one invisible.
          // Empty clears it. Unlike /nick, where an empty payload is a slip
          // worth ignoring, `/status` with nothing after it has an obvious
          // and useful reading, and it is the only way to take a status down
          // from the composer.
          await saveStatusMessage(mx, getChosenPresence(mx), status, emoji);
        },
      },
      [Command.MyAvatar]: {
        name: Command.MyAvatar,
        category: CommandCategory.Actions,
        description: 'Change your profile picture everywhere. Example: /myavatar mxc://xyzabc',
        exe: async (payload) => {
          const url = payload.trim();
          if (!url.match(/^mxc:\/\/\S+$/)) return;
          await mx.setAvatarUrl(url);
        },
      },
      [Command.Topic]: {
        name: Command.Topic,
        category: CommandCategory.Admin,
        description: 'Set the topic of this room. Example: /topic Weekly sync',
        exe: async (payload) => {
          await mx.setRoomTopic(room.roomId, payload.trim());
        },
      },
      [Command.RoomName]: {
        name: Command.RoomName,
        category: CommandCategory.Admin,
        description: 'Rename this room. Example: /roomname Project Chat',
        exe: async (payload) => {
          const name = payload.trim();
          if (name === '') return;
          await mx.setRoomName(room.roomId, name);
        },
      },
      [Command.RoomAvatar]: {
        name: Command.RoomAvatar,
        category: CommandCategory.Admin,
        description: "Change this room's picture. Example: /roomavatar mxc://xyzabc",
        exe: async (payload) => {
          const url = payload.trim();
          if (!url.match(/^mxc:\/\/\S+$/)) return;
          await mx.sendStateEvent(room.roomId, StateEvent.RoomAvatar as any, { url });
        },
      },
      [Command.Query]: {
        name: Command.Query,
        category: CommandCategory.Actions,
        description: 'Open a direct message with a user. Example: /query userId',
        exe: async (payload) => {
          const userId = payload.trim();
          if (!isUserId(userId) || userId === mx.getSafeUserId()) return;
          await openDm(userId);
        },
      },
      [Command.Whois]: {
        name: Command.Whois,
        category: CommandCategory.Actions,
        description: 'Show a user profile. Example: /whois userId',
        exe: async (payload) => {
          const userId = payload.trim();
          if (!isUserId(userId)) return;
          // The profile popout anchors to a rect; there is no click to take one
          // from here, so anchor it to the middle of the window.
          const cords = new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 0, 0);
          openUserProfile(room.roomId, undefined, userId, cords, 'Top');
        },
      },
      [Command.UpgradeRoom]: {
        name: Command.UpgradeRoom,
        category: CommandCategory.Admin,
        description: 'Upgrade this room to a new version. Example: /upgraderoom 11',
        exe: async (payload) => {
          const version = payload.trim();
          // No default version: an upgrade replaces the room with a new one and
          // leaves a tombstone behind, so it should never happen because
          // somebody typed the command and pressed enter to see what it did.
          if (version === '') return;
          await mx.upgradeRoom(room.roomId, version);
        },
      },
      [Command.DiscardSession]: {
        name: Command.DiscardSession,
        category: CommandCategory.Advanced,
        description: 'Force a new encryption session in this room (debugging).',
        exe: async () => {
          await mx.getCrypto()?.forceDiscardSession(room.roomId);
        },
      },
      [Command.Help]: {
        name: Command.Help,
        category: CommandCategory.Advanced,
        description: 'List the commands, with what each one does.',
        exe: async () => {
          prompts?.help();
        },
      },
      [Command.Msg]: {
        name: Command.Msg,
        category: CommandCategory.Actions,
        args: '<user-id> [<message>]',
        description: 'Open a direct message with a user and send them a message.',
        validate: (payload) => {
          const { userId } = parseMsgArgs(payload);
          if (!isUserId(userId)) {
            return 'Usage: /msg <user-id> [<message>], for example /msg @alice:example.org Hello';
          }
          if (userId === mx.getSafeUserId()) {
            return 'You cannot open a direct message with yourself.';
          }
          return undefined;
        },
        exe: async (payload) => {
          const { userId, message } = parseMsgArgs(payload);
          const dmRoomId = await openDm(userId);
          if (message.trim() === '') return;
          await mx.sendMessage(dmRoomId, {
            msgtype: MsgType.Text,
            body: message,
            'm.mentions': {},
          } as any);
        },
      },
      [Command.JumpToDate]: {
        name: Command.JumpToDate,
        category: CommandCategory.Actions,
        args: '<YYYY-MM-DD>',
        description:
          'Jump to the first message on or after a date. A time can follow: 2026-12-19T14:30',
        validate: (payload) =>
          parseJumpDate(payload) === undefined
            ? `Could not read the date "${payload.trim()}". Use YYYY-MM-DD.`
            : undefined,
        exe: async (payload) => {
          const ts = parseJumpDate(payload);
          if (ts === undefined) return;
          const result = await mx.timestampToEvent(room.roomId, ts, Direction.Forward);
          navigateRoom(room.roomId, result.event_id);
        },
      },
      [Command.Verify]: {
        name: Command.Verify,
        category: CommandCategory.Advanced,
        args: '<device-id> <device-fingerprint>',
        description: 'Verify one of your own devices by its fingerprint (session key).',
        validate: (payload) =>
          parseVerifyArgs(payload) ? undefined : 'Usage: /verify <device-id> <device-fingerprint>',
        exe: async (payload) => {
          const args = parseVerifyArgs(payload);
          if (!args) return;
          prompts?.verify(args.deviceId, args.fingerprint);
        },
      },
      [Command.DevTools]: {
        name: Command.DevTools,
        category: CommandCategory.Advanced,
        description: "Open this room's developer tools.",
        exe: async () => {
          openRoomSettings(room.roomId, space?.roomId, RoomSettingsPage.DeveloperToolsPage);
        },
      },
      [Command.AddWidget]: {
        name: Command.AddWidget,
        category: CommandCategory.Admin,
        args: '<url | embed code>',
        description: 'Add a widget to this room from a URL or an <iframe> embed code.',
        validate: (payload) => {
          if (!permissions.stateEvent(WIDGET_STATE_TYPE, mx.getSafeUserId())) {
            return 'You do not have permission to change the widgets in this room.';
          }
          const input = readWidgetUrlInput(payload);
          if ('error' in input) return input.error;
          const check = checkWidgetUrl(input.url);
          return check.ok ? undefined : check.message;
        },
        exe: async (payload) => {
          const input = readWidgetUrlInput(payload);
          if ('error' in input) return;
          const check = checkWidgetUrl(input.url);
          if (!check.ok) return;
          await addRoomWidget(mx, room.roomId, check.url.href, check.url.hostname);
        },
      },
      [Command.HoldCall]: {
        name: Command.HoldCall,
        category: CommandCategory.Calls,
        description:
          'Put the call in this room on hold: your microphone, camera and screen share go off and you stop hearing the others.',
        validate: () => {
          if (!roomCall) return 'You are not in a call in this room.';
          if (roomCall.control.onHold) return 'The call is already on hold.';
          return undefined;
        },
        exe: async () => {
          await roomCall?.control.hold();
        },
      },
      [Command.UnholdCall]: {
        name: Command.UnholdCall,
        category: CommandCategory.Calls,
        description:
          'Take the call in this room off hold: microphone, camera and sound go back to how they were.',
        validate: () => {
          if (!roomCall) return 'You are not in a call in this room.';
          if (!roomCall.control.onHold) return 'The call is not on hold.';
          return undefined;
        },
        exe: async () => {
          await roomCall?.control.unhold();
        },
      },
      [Command.Poll]: {
        name: Command.Poll,
        category: CommandCategory.Messages,
        description: 'Create a poll',
        exe: async () => undefined,
      },
      [Command.Location]: {
        name: Command.Location,
        category: CommandCategory.Messages,
        description: 'Share your location',
        exe: async () => undefined,
      },
      [Command.Rainbow]: {
        name: Command.Rainbow,
        category: CommandCategory.Messages,
        description: 'Send message in rainbow colours',
        exe: async () => undefined,
      },
      [Command.RainbowMe]: {
        name: Command.RainbowMe,
        category: CommandCategory.Messages,
        description: 'Send action message in rainbow colours',
        exe: async () => undefined,
      },
      [Command.Plain]: {
        name: Command.Plain,
        category: CommandCategory.Messages,
        description: 'Send message without markdown formatting',
        exe: async () => undefined,
      },
      [Command.Html]: {
        name: Command.Html,
        category: CommandCategory.Messages,
        description: 'Send message as raw HTML',
        exe: async () => undefined,
      },
      [Command.Spoiler]: {
        name: Command.Spoiler,
        category: CommandCategory.Messages,
        args: '<message>',
        description: 'Send a message hidden behind a spoiler.',
        validate: (payload) => (payload.trim() === '' ? 'Usage: /spoiler <message>' : undefined),
        exe: async () => undefined,
      },
      [Command.Confetti]: {
        name: Command.Confetti,
        category: CommandCategory.Effects,
        description: 'Send message with confetti',
        exe: async () => undefined,
      },
      [Command.Fireworks]: {
        name: Command.Fireworks,
        category: CommandCategory.Effects,
        description: 'Send message with fireworks',
        exe: async () => undefined,
      },
      [Command.Snowfall]: {
        name: Command.Snowfall,
        category: CommandCategory.Effects,
        description: 'Send message with snowfall',
        exe: async () => undefined,
      },
      [Command.Rainfall]: {
        name: Command.Rainfall,
        category: CommandCategory.Effects,
        description: 'Send message with rainfall',
        exe: async () => undefined,
      },
      [Command.Hearts]: {
        name: Command.Hearts,
        category: CommandCategory.Effects,
        description: 'Send message with hearts',
        exe: async () => undefined,
      },
    }),
    [
      mx,
      room,
      navigateRoom,
      navigate,
      openUserProfile,
      openDm,
      prompts,
      openRoomSettings,
      space,
      permissions,
      roomCall,
    ],
  );

  return commands;
};
