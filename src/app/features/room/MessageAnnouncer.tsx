import { useEffect, useRef, useState } from 'react';
import {
  MatrixEvent,
  MatrixEventEvent,
  MsgType,
  Room,
  RoomEvent,
  RoomEventHandlerMap,
} from 'matrix-js-sdk';
import { MessageEvent } from '../../../types/matrix/room';
import { ScreenReaderOnly } from '../../styles/Accessibility.css';
import { getMemberDisplayName, trimReplyFromBody } from '../../utils/room';
import { getMxIdLocalPart } from '../../utils/matrix';

const MEDIA_WORDS: Record<string, string> = {
  [MsgType.Image]: 'sent a picture',
  [MsgType.Video]: 'sent a video',
  [MsgType.Audio]: 'sent audio',
  [MsgType.File]: 'sent a file',
  [MsgType.Location]: 'shared a location',
};
const MAX_BODY = 300;
/** Messages that arrive together are read as one. */
const BATCH_MS = 400;

const describe = (room: Room, mEvent: MatrixEvent): string | undefined => {
  const sender = mEvent.getSender();
  if (!sender || mEvent.isRedacted()) return undefined;
  const name = getMemberDisplayName(room, sender) ?? getMxIdLocalPart(sender) ?? sender;
  if (mEvent.getType() === MessageEvent.Sticker) return `${name} sent a sticker`;
  if (mEvent.getType() !== MessageEvent.RoomMessage) return undefined;

  const { msgtype, body } = mEvent.getContent();
  // An edit repeats a message that was already read.
  if (mEvent.isRelation('m.replace') || typeof body !== 'string') return undefined;
  if (typeof msgtype === 'string' && MEDIA_WORDS[msgtype]) return `${name} ${MEDIA_WORDS[msgtype]}`;
  return `${name}: ${trimReplyFromBody(body).slice(0, MAX_BODY)}`;
};

type MessageAnnouncerProps = {
  room: Room;
  /** Senders whose messages the timeline does not show. */
  isHidden: (userId: string) => boolean;
};

/**
 * Reads out new messages in the open room. The timeline itself is not a live region: loading
 * history adds rows to it too, and all of them would be read.
 */
export function MessageAnnouncer({ room, isHidden }: MessageAnnouncerProps) {
  const [text, setText] = useState('');
  const isHiddenRef = useRef(isHidden);
  isHiddenRef.current = isHidden;

  useEffect(() => {
    let waiting: string[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const undecrypted = new Set<MatrixEvent>();

    const announce = (mEvent: MatrixEvent) => {
      const line = describe(room, mEvent);
      if (!line) return;
      waiting.push(line);
      timer ??= setTimeout(() => {
        setText(waiting.join('\n'));
        waiting = [];
        timer = undefined;
      }, BATCH_MS);
    };
    const handleDecrypted = (mEvent: MatrixEvent) => {
      undecrypted.delete(mEvent);
      if (!mEvent.isDecryptionFailure()) announce(mEvent);
    };
    const handleTimeline: RoomEventHandlerMap[RoomEvent.Timeline] = (
      mEvent,
      eventRoom,
      _toStart,
      _removed,
      data,
    ) => {
      if (!data.liveEvent || eventRoom?.roomId !== room.roomId) return;
      const sender = mEvent.getSender();
      if (!sender || sender === room.myUserId || isHiddenRef.current(sender)) return;
      if (mEvent.threadRootId && !mEvent.isThreadRoot) return;
      if (mEvent.isEncrypted() && !mEvent.getClearContent()) {
        undecrypted.add(mEvent);
        mEvent.once(MatrixEventEvent.Decrypted, handleDecrypted);
        return;
      }
      announce(mEvent);
    };

    room.on(RoomEvent.Timeline, handleTimeline);
    return () => {
      clearTimeout(timer);
      room.removeListener(RoomEvent.Timeline, handleTimeline);
      undecrypted.forEach((mEvent) => mEvent.off(MatrixEventEvent.Decrypted, handleDecrypted));
    };
  }, [room]);

  return (
    <div role="status" className={ScreenReaderOnly}>
      {text}
    </div>
  );
}
