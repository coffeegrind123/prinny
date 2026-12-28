import {
  EncryptedAttachmentInfo,
  decryptAttachment,
  encryptAttachment,
} from 'browser-encrypt-attachment';
import {
  EventTimeline,
  MatrixClient,
  MatrixError,
  getHttpUriForMxc,
  MatrixEvent,
  Room,
  RoomMember,
  UploadProgress,
  UploadResponse,
} from 'matrix-js-sdk';
import to from './await-to';
import { factoryRoomIdByActivity } from './sort';
import { getMediaAuthHeaders } from '../../sw-session';
import { IImageInfo, IThumbnailContent, IVideoInfo } from '../../types/matrix/common';
import { AccountDataEvent } from '../../types/matrix/accountData';
import { getStateEvent } from './room';
import { Membership, StateEvent } from '../../types/matrix/room';

const DOMAIN_REGEX = /\b(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}\b/;

export const isServerName = (serverName: string): boolean => DOMAIN_REGEX.test(serverName);

const matchMxId = (id: string): RegExpMatchArray | null => id.match(/^([@$+#])([^\s:]+):(\S+)$/);

const validMxId = (id: string): boolean => !!matchMxId(id);

export const getMxIdServer = (userId: string): string | undefined => matchMxId(userId)?.[3];

export const getMxIdLocalPart = (userId: string): string | undefined => matchMxId(userId)?.[2];

export const isUserId = (id: string): boolean => validMxId(id) && id.startsWith('@');

export const isRoomId = (id: string): boolean => id.startsWith('!');

export const isRoomAlias = (id: string): boolean => validMxId(id) && id.startsWith('#');

export const getCanonicalAliasRoomId = (mx: MatrixClient, alias: string): string | undefined =>
  mx
    .getRooms()
    ?.find(
      (room) =>
        room.getCanonicalAlias() === alias &&
        getStateEvent(room, StateEvent.RoomTombstone) === undefined,
    )?.roomId;

export const getCanonicalAliasOrRoomId = (mx: MatrixClient, roomId: string): string => {
  const room = mx.getRoom(roomId);
  if (!room) return roomId;
  if (getStateEvent(room, StateEvent.RoomTombstone) !== undefined) return roomId;
  const alias = room.getCanonicalAlias();
  if (alias && getCanonicalAliasRoomId(mx, alias) === roomId) {
    return alias;
  }
  return roomId;
};

export const getImageInfo = (img: HTMLImageElement, fileOrBlob: File | Blob): IImageInfo => {
  const info: IImageInfo = {};
  info.w = img.width;
  info.h = img.height;
  info.mimetype = fileOrBlob.type;
  info.size = fileOrBlob.size;
  return info;
};

/**
 * What a loaded video element tells about the video. A recording streamed to a file without an
 * index has no known duration (Infinity), and a picture this browser can't decode (H.265 where
 * there is no decoder for it) has no size (0x0); both are left out instead of sent wrong.
 */
export const getVideoInfo = (
  video: Pick<HTMLVideoElement, 'duration' | 'videoWidth' | 'videoHeight'>,
  fileOrBlob: File | Blob,
): IVideoInfo => {
  const info: IVideoInfo = { mimetype: fileOrBlob.type, size: fileOrBlob.size };
  if (Number.isFinite(video.duration)) {
    info.duration = Math.floor(video.duration * 1000);
  }
  if (video.videoWidth > 0 && video.videoHeight > 0) {
    info.w = video.videoWidth;
    info.h = video.videoHeight;
  }
  return info;
};

export const getThumbnailContent = (thumbnailInfo: {
  thumbnail: File | Blob;
  encInfo: EncryptedAttachmentInfo | undefined;
  mxc: string;
  width: number;
  height: number;
}): IThumbnailContent => {
  const { thumbnail, encInfo, mxc, width, height } = thumbnailInfo;

  const content: IThumbnailContent = {
    thumbnail_info: {
      mimetype: thumbnail.type,
      size: thumbnail.size,
      w: width,
      h: height,
    },
  };
  if (encInfo) {
    content.thumbnail_file = {
      ...encInfo,
      url: mxc,
    };
  } else {
    content.thumbnail_url = mxc;
  }
  return content;
};

export const encryptFile = async (
  file: File | Blob,
): Promise<{
  encInfo: EncryptedAttachmentInfo;
  file: File;
  originalFile: File | Blob;
}> => {
  const dataBuffer = await file.arrayBuffer();
  const encryptedAttachment = await encryptAttachment(dataBuffer);
  // A Blob has no `name` — and generateThumbnailContent() encrypts exactly that:
  // the canvas Blob from getThumbnail(). `new File([...], undefined)` stringifies
  // its name argument, so encrypted thumbnails were being uploaded as a file
  // literally called "undefined".
  const name = file instanceof File ? file.name : 'attachment';
  const encFile = new File([encryptedAttachment.data], name, {
    type: file.type,
  });
  return {
    encInfo: encryptedAttachment.info,
    file: encFile,
    originalFile: file,
  };
};

// Event content is untrusted, so a missing field passes through for the library's own
// "Invalid info" error instead of throwing a TypeError here.
const stripBase64Padding = <T>(value: T): T =>
  (typeof value === 'string' ? value.replace(/=+$/, '') : value) as T;

// browser-encrypt-attachment compares the ciphertext digest as *unpadded* base64 with a plain
// string compare, so a sender that pads `hashes.sha256` fails with "Mismatched SHA-256 digest"
// and the file never opens. The spec says unpadded, but padded values are seen in the wild,
// and a padded JWK `k` can also be refused by importKey.
const normalizeEncInfo = (encInfo: EncryptedAttachmentInfo): EncryptedAttachmentInfo => ({
  ...encInfo,
  iv: stripBase64Padding(encInfo.iv),
  key: encInfo.key && { ...encInfo.key, k: stripBase64Padding(encInfo.key.k) },
  hashes:
    encInfo.hashes &&
    Object.fromEntries(
      Object.entries(encInfo.hashes).map(([name, hash]) => [name, stripBase64Padding(hash)]),
    ),
});

/** The attachment's file info or key is malformed, so it cannot be decrypted. Retrying won't help. */
export class AttachmentUnreadableError extends Error {
  constructor() {
    super('Attachment could not be decrypted');
    this.name = 'AttachmentUnreadableError';
  }
}

/**
 * The ciphertext does not match the SHA-256 hash in the event: the file was altered after it was
 * encrypted, or the event was. Its content must not be shown.
 */
export class AttachmentTamperedError extends Error {
  constructor() {
    super('Attachment failed its integrity check');
    this.name = 'AttachmentTamperedError';
  }
}

/** A failure that a retry cannot fix, so the UI offers none. */
export const isFinalAttachmentError = (error: unknown): boolean =>
  error instanceof AttachmentTamperedError || error instanceof AttachmentUnreadableError;

// browser-encrypt-attachment's message for a hash mismatch, pinned by decryptFile.test.ts.
const HASH_MISMATCH_MESSAGE = 'Mismatched SHA-256 digest';

export const decryptFile = async (
  dataBuffer: ArrayBuffer,
  type: string,
  encInfo: EncryptedAttachmentInfo,
): Promise<Blob> => {
  let dataArray: ArrayBuffer;
  try {
    // normalizeEncInfo runs inside the try: a missing info object fails there.
    dataArray = await decryptAttachment(dataBuffer, normalizeEncInfo(encInfo));
  } catch (e) {
    if (e instanceof Error && e.message === HASH_MISMATCH_MESSAGE) {
      throw new AttachmentTamperedError();
    }
    // Missing info, a malformed key or IV, or any other decrypt failure. The library's text is
    // not for the UI, so it goes to the console and the user sees the generic message.
    console.warn('Attachment decryption failed:', e instanceof Error ? e.message : e);
    throw new AttachmentUnreadableError();
  }
  const blob = new Blob([dataArray], { type });
  return blob;
};

export type TUploadContent = File | Blob;

// Display name for something being uploaded. Everything the user picks, drops or
// pastes is a File; the Blob arm of TUploadContent covers generated content such
// as canvas thumbnails, which has no name of its own.
export const getUploadContentName = (file: TUploadContent): string =>
  file instanceof File ? file.name : 'attachment';

export type ContentUploadOptions = {
  name?: string;
  fileType?: string;
  hideFilename?: boolean;
  onPromise?: (promise: Promise<UploadResponse>) => void;
  onProgress?: (progress: UploadProgress) => void;
  onSuccess: (mxc: string) => void;
  onError: (error: MatrixError) => void;
};

export const uploadContent = async (
  mx: MatrixClient,
  file: TUploadContent,
  options: ContentUploadOptions,
) => {
  const { name, fileType, hideFilename, onProgress, onPromise, onSuccess, onError } = options;

  const uploadPromise = mx.uploadContent(file, {
    name,
    type: fileType,
    includeFilename: !hideFilename,
    progressHandler: onProgress,
  });
  onPromise?.(uploadPromise);
  try {
    const data = await uploadPromise;
    const mxc = data.content_uri;
    if (mxc) onSuccess(mxc);
    else onError(new MatrixError(data));
  } catch (e: any) {
    // Re-wrapping a MatrixError would bake its "MatrixError: [413] … (url)"
    // message into the new one's text and lose its status and errcode.
    if (e instanceof MatrixError) {
      onError(e);
      return;
    }
    const error = typeof e?.message === 'string' ? e.message : undefined;
    onError(new MatrixError({ error }));
  }
};

export const matrixEventByRecency = (m1: MatrixEvent, m2: MatrixEvent) => m2.getTs() - m1.getTs();

export const factoryEventSentBy = (senderId: string) => (ev: MatrixEvent) =>
  ev.getSender() === senderId;

export const eventWithShortcode = (ev: MatrixEvent) =>
  typeof ev.getContent().shortcode === 'string';

const PRESENT_MEMBERSHIPS = new Set<string>([Membership.Join, Membership.Invite]);

/**
 * The existing DM with `userId`, to reuse instead of creating another.
 *
 * m.direct is the real signal; the member-count guess below is only the
 * fallback for rooms nobody tagged. Used alone it missed unencrypted DMs
 * (bridges, older rooms) and any DM a third person had once joined and left,
 * since getMembers() counts departed members, and so created a duplicate.
 */
export const getDMRoomFor = (mx: MatrixClient, userId: string): Room | undefined => {
  const directRoomIds: unknown = mx.getAccountData(AccountDataEvent.Direct as any)?.getContent()[
    userId
  ];
  const tagged = (Array.isArray(directRoomIds) ? (directRoomIds as string[]) : [])
    .filter((roomId) => typeof roomId === 'string')
    .sort(factoryRoomIdByActivity(mx))
    .map((roomId) => mx.getRoom(roomId))
    .filter((room): room is Room => room?.getMyMembership() === Membership.Join);

  if (tagged.length > 0) {
    // A room the other user is still in beats one they left.
    return (
      tagged.find((room) => PRESENT_MEMBERSHIPS.has(room.getMember(userId)?.membership ?? '')) ??
      tagged[0]
    );
  }

  // The server's joined count, not the members loaded: with lazy loading a big room has only the
  // few members seen so far loaded, and looked like a two-person room.
  const dmLikeRooms = mx
    .getRooms()
    .filter(
      (room) =>
        room.getMyMembership() === Membership.Join &&
        room.hasEncryptionStateEvent() &&
        room.getJoinedMemberCount() <= 2,
    );

  return dmLikeRooms.find((room) => room.getMember(userId));
};

export const guessDmRoomUserId = (room: Room, myUserId: string): string => {
  const getOldestMember = (members: RoomMember[]): RoomMember | undefined => {
    let oldestMemberTs: number | undefined;
    let oldestMember: RoomMember | undefined;

    const pickOldestMember = (member: RoomMember) => {
      if (member.userId === myUserId) return;

      if (
        oldestMemberTs === undefined ||
        (member.events.member && member.events.member.getTs() < oldestMemberTs)
      ) {
        oldestMember = member;
        oldestMemberTs = member.events.member?.getTs();
      }
    };

    members.forEach(pickOldestMember);

    return oldestMember;
  };

  // Pick the joined user who's been here longest (and isn't us),
  const member = getOldestMember(room.getJoinedMembers());
  if (member) return member.userId;

  // if there are no joined members other than us, use the oldest member
  const member1 = getOldestMember(
    room.getLiveTimeline().getState(EventTimeline.FORWARDS)?.getMembers() ?? [],
  );
  return member1?.userId ?? myUserId;
};

/**
 * A copy of m.direct with only well-formed entries: lists of room IDs. Any client can write the
 * account data, and a value that is not a list was copied back as it was.
 */
const directRoomLists = (mx: MatrixClient): Record<string, string[]> => {
  const content: unknown = mx.getAccountData(AccountDataEvent.Direct as any)?.getContent();
  const lists: Record<string, string[]> = {};
  if (typeof content !== 'object' || content === null) {
    return lists;
  }
  Object.entries(content).forEach(([userId, roomIds]) => {
    if (Array.isArray(roomIds)) {
      lists[userId] = roomIds.filter((roomId): roomId is string => typeof roomId === 'string');
    }
  });
  return lists;
};

export const addRoomIdToMDirect = async (
  mx: MatrixClient,
  roomId: string,
  userId: string,
): Promise<void> => {
  const userIdToRoomIds = directRoomLists(mx);

  // remove it from the lists of any others users
  // (it can only be a DM room for one person)
  Object.keys(userIdToRoomIds).forEach((targetUserId) => {
    const roomIds = userIdToRoomIds[targetUserId];

    if (targetUserId !== userId) {
      const indexOfRoomId = roomIds.indexOf(roomId);
      if (indexOfRoomId > -1) {
        roomIds.splice(indexOfRoomId, 1);
      }
    }
  });

  const roomIds = userIdToRoomIds[userId] || [];
  if (roomIds.indexOf(roomId) === -1) {
    roomIds.push(roomId);
  }
  userIdToRoomIds[userId] = roomIds;

  await mx.setAccountData(AccountDataEvent.Direct as any, userIdToRoomIds as any);
};

export const removeRoomIdFromMDirect = async (mx: MatrixClient, roomId: string): Promise<void> => {
  const userIdToRoomIds = directRoomLists(mx);

  Object.keys(userIdToRoomIds).forEach((targetUserId) => {
    const roomIds = userIdToRoomIds[targetUserId];
    const indexOfRoomId = roomIds.indexOf(roomId);
    if (indexOfRoomId > -1) {
      roomIds.splice(indexOfRoomId, 1);
    }
  });

  await mx.setAccountData(AccountDataEvent.Direct as any, userIdToRoomIds as any);
};

export const mxcUrlToHttp = (
  mx: MatrixClient,
  mxcUrl: string,
  useAuthentication?: boolean,
  width?: number,
  height?: number,
  resizeMethod?: string,
  allowDirectLinks?: boolean,
  allowRedirects?: boolean,
  animated?: boolean,
): string | null => {
  if (animated === undefined) {
    return mx.mxcUrlToHttp(
      mxcUrl,
      width,
      height,
      resizeMethod,
      allowDirectLinks,
      allowRedirects,
      useAuthentication,
    );
  }
  // The client method cannot pass `animated`; without it servers thumbnail only the first frame.
  return (
    getHttpUriForMxc(
      mx.baseUrl,
      mxcUrl,
      width,
      height,
      resizeMethod,
      allowDirectLinks,
      allowRedirects,
      useAuthentication,
      animated,
    ) || null
  );
};

export const downloadMedia = async (src: string, signal?: AbortSignal): Promise<Blob> => {
  // Authenticated twice over, deliberately. The service worker rewrites media
  // requests with its own token and is the ONLY mechanism available to an
  // `<img src>`, but it is missing on an uncontrolled page and empty until the
  // client has answered its session request — and a media fetch that slips
  // through either gap comes back 401 M_MISSING_TOKEN. Unlike an `<img>`, this
  // call can simply carry the header itself, and the worker passes a request it
  // has no token for through untouched, so the header survives.
  const res = await fetch(src, {
    method: 'GET',
    headers: getMediaAuthHeaders(src),
    signal,
  });
  // Without this guard a non-2xx response (e.g. a 401 whose body is
  // `{"errcode":"M_MISSING_TOKEN"}`) flows on as if it were the media: the
  // JSON gets handed to decryptAttachment, its SHA-256 never matches the
  // event's hash, and the only symptom the user sees is the misleading
  // "Mismatched SHA-256 digest". Fail loudly with the real HTTP status.
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `Media download failed: ${res.status} ${res.statusText}${detail ? ` — ${detail.slice(0, 200)}` : ''}`,
    );
  }
  const blob = await res.blob();
  return blob;
};

export const downloadEncryptedMedia = async (
  src: string,
  decryptContent: (buf: ArrayBuffer) => Promise<Blob>,
  signal?: AbortSignal,
): Promise<Blob> => {
  const encryptedContent = await downloadMedia(src, signal);
  const decryptedContent = await decryptContent(await encryptedContent.arrayBuffer());

  return decryptedContent;
};

export type RateLimitedFailure<T> = { item: T; index: number; error: unknown };

/**
 * Runs the callbacks one at a time, waiting out 429s, and returns the items that still failed
 * (any other error, or 429 retries used up). It used to swallow every non-429 error, so bulk
 * actions (add rooms to a space, decline all invites, reorder) reported success with items
 * missing.
 */
export const rateLimitedActions = async <T, R = void>(
  data: T[],
  callback: (item: T, index: number) => Promise<R>,
  maxRetryCount?: number,
): Promise<RateLimitedFailure<T>[]> => {
  let retryCount = 0;

  let actionInterval = 0;
  const failures: RateLimitedFailure<T>[] = [];

  const sleepForMs = (ms: number) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  const performAction = async (dataItem: T, index: number): Promise<void> => {
    const [err] = await to<R, MatrixError>(callback(dataItem, index));
    if (!err) {
      return;
    }

    if (err.httpStatus === 429 && retryCount < (maxRetryCount ?? Infinity)) {
      const waitMS = err.getRetryAfterMs() ?? 3000;
      actionInterval = waitMS * 1.5;
      await sleepForMs(waitMS);
      retryCount += 1;

      await performAction(dataItem, index);
      return;
    }

    failures.push({ item: dataItem, index, error: err });
  };

  for (let i = 0; i < data.length; i += 1) {
    const dataItem = data[i];
    retryCount = 0;
    // eslint-disable-next-line no-await-in-loop
    await performAction(dataItem, i);
    if (actionInterval > 0) {
      // eslint-disable-next-line no-await-in-loop
      await sleepForMs(actionInterval);
    }
  }

  return failures;
};

/** Logs the actions that failed, for bulk actions with no error display of their own. */
export const warnFailures = (what: string, failures: RateLimitedFailure<unknown>[]): void => {
  if (failures.length > 0) {
    console.warn(`[${what}] ${failures.length} action(s) failed`, failures);
  }
};

/** Throws a summary ("2 actions failed: <first reason>") when any action failed. */
export const assertAllSucceeded = (failures: RateLimitedFailure<unknown>[]): void => {
  if (failures.length === 0) {
    return;
  }
  const { error } = failures[0];
  const reason = error instanceof Error ? error.message : String(error);
  throw new Error(`${failures.length} action${failures.length === 1 ? '' : 's'} failed: ${reason}`);
};

export const knockSupported = (version: string): boolean => {
  const unsupportedVersion = ['1', '2', '3', '4', '5', '6'];
  return !unsupportedVersion.includes(version);
};
export const restrictedSupported = (version: string): boolean => {
  const unsupportedVersion = ['1', '2', '3', '4', '5', '6', '7'];
  return !unsupportedVersion.includes(version);
};
export const knockRestrictedSupported = (version: string): boolean => {
  const unsupportedVersion = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return !unsupportedVersion.includes(version);
};
export const creatorsSupported = (version: string): boolean => {
  const unsupportedVersion = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
  return !unsupportedVersion.includes(version);
};
