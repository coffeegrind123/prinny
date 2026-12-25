import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { FocusTrap } from './focus-trap';
import {
  Avatar,
  Box,
  Button,
  color,
  config,
  Icon,
  Icons,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Text,
  toRem,
} from 'folds';
import { Dialog, DialogTitle } from './dialog';
import {
  EventTimelineSetHandlerMap,
  EventType,
  MatrixEvent,
  RelationType,
  Room,
  RoomEvent,
} from 'matrix-js-sdk';
import { IRTCNotificationContent, RTCNotificationType } from 'matrix-js-sdk/lib/matrixrtc/types';
import { CryptoBackend } from 'matrix-js-sdk/lib/common-crypto/CryptoBackend';
import {
  CallEmbedContextProvider,
  CallEmbedRefContextProvider,
  useCallHangupEvent,
  useCallJoined,
  useCallThemeSync,
  useCallMemberSoundSync,
  useCallPreferenceSync,
  useCallStartPreferences,
  useCallStart,
} from '../hooks/useCallEmbed';
import { callChatAtom, callEmbedAtom } from '../state/callEmbed';
import { openCaptureSession } from '../utils/screen-share';
import { CallEmbed } from '../plugins/call';
import { CallPermissionPrompt } from '../features/call/CallPermissionPrompt';
import { useSelectedRoom } from '../hooks/router/useSelectedRoom';
import { ScreenSize, useScreenSizeContext } from '../hooks/useScreenSize';
import { useMatrixClient } from '../hooks/useMatrixClient';
import { getSoundUrl } from '../sound/soundPacks';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { useCallMembersChange, useCallSession } from '../hooks/useCall';
import { useRoomAvatar, useRoomName } from '../hooks/useRoomMeta';
import { mDirectAtom } from '../state/mDirectList';
import { useMediaAuthentication } from '../hooks/useMediaAuthentication';
import { getMxIdLocalPart, mxcUrlToHttp } from '../utils/matrix';
import { RoomAvatar, RoomIcon } from './room-avatar';
import { useRoomNavigate } from '../hooks/useRoomNavigate';
import { holdForegroundMicrophone } from '../utils/mobile-push';
import { useCallNotification } from '../hooks/useCallNotification';
import { declineRing, isOwnDecline, isRingOver, Ring } from '../plugins/call/ring';
import { archivedDirectsAtom } from '../state/archivedDirects';
import {
  AnsweredCall,
  callerLabel,
  onAnsweredCall,
  setCallPreferences,
} from '../utils/call-notification';
import { getMemberDisplayName, getNotificationType, getStateEvent } from '../utils/room';
import { Membership, NotificationType, StateEvent } from '../../types/matrix/room';
import { getPowersLevelFromMatrixEvent } from '../hooks/usePowerLevels';
import { getRoomCreatorsForRoomId } from '../hooks/useRoomCreators';
import { getRoomPermissionsAPI } from '../hooks/useRoomPermissions';
import { useLivekitSupport } from '../hooks/useLivekitSupport';
import { CallAvatarAnimation } from '../styles/Animations.css';
import { webRTCSupported } from '../utils/rtc';

type IncomingCallInfo = Ring & {
  sender: string;
  senderTs: number;
  lifetime: number;
  intent?: string;
  notificationType: RTCNotificationType;
};
type IncomingCallProps = {
  dm: boolean;
  info: IncomingCallInfo;
  onIgnore: () => void;
  onAnswer: (room: Room, video: boolean) => void;
  onReject: (ring: Ring) => void;
};
function IncomingCall({ dm, info, onIgnore, onAnswer, onReject }: IncomingCallProps) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const livekitSupported = useLivekitSupport();
  const rtcSupported = webRTCSupported();
  const canAnswer = livekitSupported && rtcSupported;
  const { room } = info;

  const audioRef = useRef<HTMLAudioElement>(null);
  const archivedDirects = useAtomValue(archivedDirectsAtom);
  const [showNotifications] = useSetting(settingsAtom, 'showNotifications');
  const [contentMode] = useSetting(settingsAtom, 'notificationContentMode');
  const [soundPack] = useSetting(settingsAtom, 'soundPack');
  // The master "Notification Sound" switch covers the incoming-call ring too: someone who has
  // turned sounds off should not be rung at full volume. The call dialog still appears.
  const [notificationSounds] = useSetting(settingsAtom, 'isNotificationSounds');

  const roomName = useRoomName(room);
  const roomAvatar = useRoomAvatar(room, dm);
  const avatarUrl = roomAvatar
    ? (mxcUrlToHttp(mx, roomAvatar, useAuthentication, 96, 96, 'crop') ?? undefined)
    : undefined;

  // The caller redacts the ring when they hang up or stop ringing: close the prompt. A redaction
  // that arrived before this mounted shows on the event itself.
  useEffect(() => {
    const { ringEventId } = info;
    if (room.findEventById(ringEventId)?.isRedacted()) {
      onIgnore();
      return undefined;
    }
    const handleRedaction = (redaction: MatrixEvent) => {
      if (redaction.getAssociatedId() === ringEventId) {
        onIgnore();
      }
    };
    room.on(RoomEvent.Redaction, handleRedaction);
    // Declined on another device.
    const handleTimeline = (event: MatrixEvent) => {
      if (isOwnDecline(event, mx.getSafeUserId(), ringEventId)) {
        onIgnore();
      }
    };
    room.on(RoomEvent.Timeline, handleTimeline);
    return () => {
      room.removeListener(RoomEvent.Redaction, handleRedaction);
      room.removeListener(RoomEvent.Timeline, handleTimeline);
    };
  }, [mx, room, info, onIgnore]);

  const expiresAt = info.senderTs + info.lifetime;
  useEffect(() => {
    const check = () => {
      if (Date.now() >= expiresAt) onIgnore();
    };
    const timer = window.setTimeout(check, expiresAt - Date.now());
    // Timers of a page in the background can be late.
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [expiresAt, onIgnore]);

  // "Stop ringing" silences this device and keeps the prompt, so the call can still be answered.
  const [silenced, setSilenced] = useState(false);
  const stopRinging = () => {
    setSilenced(true);
    audioRef.current?.pause();
  };

  const session = useCallSession(room);
  useCallMembersChange(
    session,
    useCallback(
      (members) => {
        if (isRingOver(members, mx.getSafeUserId())) {
          onIgnore();
        }
      },
      [mx, onIgnore],
    ),
  );

  const rings = info.notificationType === 'ring' && notificationSounds && !silenced;
  const video = info.intent === 'video';
  const answer = () => onAnswer(room, video);
  const decline = () => (dm ? onReject(info) : onIgnore());

  const notifies =
    showNotifications &&
    !archivedDirects.has(room.roomId) &&
    getNotificationType(mx, room.roomId) !== NotificationType.Mute;
  const senderName =
    getMemberDisplayName(room, info.sender) ?? getMxIdLocalPart(info.sender) ?? info.sender;
  const caller = callerLabel(senderName, dm ? undefined : roomName);
  const inSystemNotification = useCallNotification(
    notifies
      ? {
          eventId: info.ringEventId,
          roomId: room.roomId,
          name: contentMode === 'hidden' ? 'Incoming call' : caller,
          video,
          silent: !rings,
          expiresAt,
          icon:
            avatarUrl && contentMode !== 'hidden'
              ? {
                  url: avatarUrl,
                  accessToken: (useAuthentication && mx.getAccessToken()) || undefined,
                  homeserver: mx.baseUrl,
                }
              : undefined,
        }
      : undefined,
    () => {
      if (canAnswer) answer();
    },
    decline,
  );

  const playSound = useCallback(() => {
    const audioElement = audioRef.current;
    // A browser that blocks autoplay rejects here; the dialog is the notice that matters.
    audioElement?.play().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (inSystemNotification) {
      audioRef.current?.pause();
      return;
    }
    if (rings) {
      playSound();
    }
  }, [playSound, rings, inSystemNotification]);

  return (
    <>
      <Overlay open backdrop={<OverlayBackdrop />}>
        <OverlayCenter>
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: () => onIgnore(),
              clickOutsideDeactivates: false,
              escapeDeactivates: false,
            }}
          >
            <Dialog style={{ maxWidth: toRem(324) }}>
              <Box style={{ padding: config.space.S400 }} direction="Column" gap="700">
                <Text size="T200" align="Center">
                  {info.sender}
                </Text>
                <Box direction="Column" gap="500" alignItems="Center">
                  <Box shrink="No">
                    <Avatar size="500" className={CallAvatarAnimation}>
                      <RoomAvatar
                        roomId={room.roomId}
                        src={avatarUrl}
                        alt={roomName}
                        renderFallback={() => (
                          <RoomIcon
                            roomType={room.getType()}
                            size="400"
                            joinRule={room.getJoinRule()}
                            filled
                          />
                        )}
                      />
                    </Avatar>
                  </Box>
                  <Box grow="Yes" direction="Column" gap="100" alignItems="Center">
                    <DialogTitle size="H3" align="Center" truncate>
                      {roomName}
                    </DialogTitle>
                    <Text size="T300" align="Center">
                      Incoming Call
                    </Text>
                  </Box>
                </Box>
                {!livekitSupported && (
                  <Text
                    style={{ margin: 'auto', color: color.Critical.Main }}
                    size="L400"
                    align="Center"
                  >
                    Your homeserver does not support calling.
                  </Text>
                )}
                {!webRTCSupported && (
                  <Text
                    style={{ margin: 'auto', color: color.Critical.Main }}
                    size="L400"
                    align="Center"
                  >
                    Your browser does not support WebRTC, which is required for calling.
                  </Text>
                )}
                <Box direction="Column" gap="300">
                  <Button
                    style={{ flexGrow: 1 }}
                    variant="Success"
                    size="400"
                    radii="400"
                    onClick={answer}
                    before={
                      <Icon size="200" src={video ? Icons.VideoCamera : Icons.Phone} filled />
                    }
                    disabled={!canAnswer}
                  >
                    <Text as="span" size="B400">
                      Answer
                    </Text>
                  </Button>
                  <Button
                    style={{ flexGrow: 1 }}
                    variant="Success"
                    fill="Soft"
                    size="400"
                    radii="400"
                    onClick={decline}
                    before={<Icon size="200" src={Icons.Cross} filled />}
                  >
                    <Text as="span" size="B400">
                      {dm ? 'Reject' : 'Ignore'}
                    </Text>
                  </Button>
                  {rings && (
                    <Button
                      variant="Secondary"
                      fill="None"
                      size="300"
                      radii="400"
                      onClick={stopRinging}
                      before={<Icon size="100" src={Icons.VolumeMute} />}
                    >
                      <Text as="span" size="B300">
                        Stop ringing
                      </Text>
                    </Button>
                  )}
                </Box>
              </Box>
            </Dialog>
          </FocusTrap>
        </OverlayCenter>
      </Overlay>
      <audio ref={audioRef} src={getSoundUrl(soundPack, 'call')} loop style={{ display: 'none' }} />
    </>
  );
}

/** How long a starting page gets to hear of the room and of who is in the call. */
const ANSWERED_WAIT_MS = 15000;

/** The room of an answered call, once its call is known here or the wait is over. */
const useAnsweredRoom = (roomId: string | undefined): Room | undefined => {
  const mx = useMatrixClient();
  const [room, setRoom] = useState<Room>();

  useEffect(() => {
    setRoom(undefined);
    if (!roomId) return undefined;
    const until = Date.now() + ANSWERED_WAIT_MS;
    const check = () => {
      const found = mx.getRoom(roomId);
      if (!found) return false;
      const inCall = mx.matrixRTC.getRoomSession(found).memberships.length > 0;
      if (!inCall && Date.now() < until) return false;
      setRoom(found);
      return true;
    };
    if (check()) return undefined;
    const timer = window.setInterval(() => {
      if (check()) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [mx, roomId]);

  return room;
};

type IncomingCallListenerProps = {
  callEmbed?: CallEmbed;
  joined?: boolean;
};
function IncomingCallListener({ callEmbed, joined }: IncomingCallListenerProps) {
  const mx = useMatrixClient();
  const directs = useAtomValue(mDirectAtom);
  const { navigateRoom } = useRoomNavigate();

  const [callInfo, setCallInfo] = useState<IncomingCallInfo>();
  const [answered, setAnswered] = useState<AnsweredCall>();
  const callRoomId = answered?.roomId ?? callInfo?.room.roomId;
  const dm = callRoomId ? directs.has(callRoomId) : false;
  const startCall = useCallStart(dm);
  const startPreferences = useCallStartPreferences();

  const handleTimelineEvent: EventTimelineSetHandlerMap[RoomEvent.Timeline] = useCallback(
    async (event, room, toStartOfTimeline, removed, data) => {
      // only process rtc notification reference events.
      // we do not want to wait to decrypt all events.
      if (event.getRelation()?.rel_type !== RelationType.Reference) return;
      if (room?.isCallRoom()) return;

      if (event.isEncrypted()) {
        // shouldAttemptDecryption subsumes the isBeingDecrypted check and also
        // skips redacted and already-decrypted events; the promise below is
        // still awaited either way, so an in-flight decryption is not lost.
        if (event.shouldAttemptDecryption()) {
          await event.attemptDecryption(mx.getCrypto() as CryptoBackend);
        }
        await event.getDecryptionPromise();
      }

      if (
        !room ||
        event.getType() !== EventType.RTCNotification ||
        event.getSender() === mx.getSafeUserId() ||
        !data.liveEvent ||
        // A ring from a room we are not in, or one already called off, is not for us.
        room.getMyMembership() !== Membership.Join ||
        event.isRedacted()
      ) {
        return;
      }

      const sender = event.getSender();
      const content = event.getContent<IRTCNotificationContent>();
      const senderTs =
        content.sender_ts - event.getTs() > 20000 ? event.getTs() : content.sender_ts;
      const lifetime = Math.min(content.lifetime, 120000);
      // MSC4075 dropped `notification_type`: presentation is the receiver's
      // call, and newer senders omit it. Honour it when an older sender sets
      // it, otherwise ring for a DM and notify quietly in a group.
      const notificationType: RTCNotificationType =
        content.notification_type ?? (directs.has(room.roomId) ? 'ring' : 'notification');
      const relation =
        event.getRelation()?.rel_type === RelationType.Reference ? event.getRelation() : undefined;
      const refEventId = relation?.event_id;
      const ringEventId = event.getId();

      const mention =
        content['m.mentions']?.room ||
        content['m.mentions']?.user_ids?.includes(mx.getSafeUserId());
      if (!sender || !refEventId || !ringEventId || !mention || Date.now() >= senderTs + lifetime) {
        return;
      }

      const powerLevelsEvent = getStateEvent(room, StateEvent.RoomPowerLevels);
      const powerLevels = getPowersLevelFromMatrixEvent(powerLevelsEvent);
      const creators = getRoomCreatorsForRoomId(mx, room.roomId);
      const permissions = getRoomPermissionsAPI(creators, powerLevels);

      const hasCallPermission = permissions.stateEvent(
        StateEvent.GroupCallMemberPrefix,
        mx.getSafeUserId(),
      );
      if (!hasCallPermission) return;

      const info: IncomingCallInfo = {
        room,
        sender,
        senderTs,
        lifetime,
        intent:
          'm.call.intent' in content && typeof content['m.call.intent'] === 'string'
            ? content['m.call.intent']
            : undefined,
        notificationType,
        ringEventId,
      };

      setCallInfo(info);
    },
    [mx, directs],
  );

  useEffect(() => {
    mx.on(RoomEvent.Timeline, handleTimelineEvent);
    return () => {
      mx.removeListener(RoomEvent.Timeline, handleTimelineEvent);
    };
  }, [mx, handleTimelineEvent]);

  const handleIgnore = useCallback(() => {
    setCallInfo(undefined);
  }, []);

  const handleReject = useCallback(
    (ring: Ring) => {
      declineRing(mx, ring).catch((err) => console.error('[call] could not decline:', err));
      setCallInfo(undefined);
    },
    [mx],
  );

  const handleAnswer = useCallback(
    (room: Room, video: boolean) => {
      startCall(room, startPreferences(video));
      setCallInfo(undefined);
      navigateRoom(room.roomId);
    },
    [startCall, startPreferences, navigateRoom],
  );

  const [notificationSounds] = useSetting(settingsAtom, 'isNotificationSounds');
  const [contentMode] = useSetting(settingsAtom, 'notificationContentMode');
  useEffect(() => {
    setCallPreferences({ silent: !notificationSounds, hideCaller: contentMode === 'hidden' });
  }, [notificationSounds, contentMode]);

  // Answered from a push: there was no dialog, and this page may just have started for it.
  useEffect(() => onAnsweredCall(setAnswered), []);
  const answeredRoom = useAnsweredRoom(answered?.roomId);
  useEffect(() => {
    if (!answered || !answeredRoom) return;
    setAnswered(undefined);
    setCallInfo(undefined);
    navigateRoom(answered.roomId);
    // Over by now: the room is still where the user meant to go.
    if (mx.matrixRTC.getRoomSession(answeredRoom).memberships.length === 0) return;
    startCall(answeredRoom, startPreferences(answered.video));
  }, [mx, answered, answeredRoom, navigateRoom, startCall, startPreferences]);

  if (answered) return null;
  if (callInfo && callEmbed?.roomId === callInfo.room.roomId) {
    return null;
  }
  return !joined && callInfo ? (
    <IncomingCall
      dm={dm}
      info={callInfo}
      onIgnore={handleIgnore}
      onAnswer={handleAnswer}
      onReject={handleReject}
    />
  ) : null;
}

function CallUtils({ embed }: { embed: CallEmbed }) {
  const setCallEmbed = useSetAtom(callEmbedAtom);

  useCallMemberSoundSync(embed);
  useCallPreferenceSync(embed);
  useCallThemeSync(embed);
  useCallHangupEvent(
    embed,
    useCallback(() => {
      setCallEmbed(undefined);
    }, [setCallEmbed]),
  );

  // Tell the Android foreground service to advertise microphone usage
  // while a call is active so the OS keeps the mic open when the app
  // is backgrounded (Android 11+ revokes mic from non-microphone-typed
  // foreground services). No-op on desktop.
  useEffect(() => {
    const release = holdForegroundMicrophone();
    return () => {
      release();
    };
  }, []);

  return null;
}

type CallEmbedProviderProps = {
  children?: ReactNode;
};
export function CallEmbedProvider({ children }: CallEmbedProviderProps) {
  const callEmbed = useAtomValue(callEmbedAtom);
  const callEmbedRef = useRef<HTMLDivElement>(null);
  const joined = useCallJoined(callEmbed);

  // Hold the Linux capture gate open while a call is up. Element Call asks for
  // the microphone and the screen from inside its own iframe, so the one-shot
  // arming used elsewhere can never cover it — without this, screen sharing
  // from a call is refused with nothing to indicate why. Closing it on leave is
  // what keeps the widening bounded to the call.
  useEffect(() => {
    if (!callEmbed) return undefined;
    // The shell's gate expires unless renewed, so hold it open for as long as
    // this call is mounted and let it lapse otherwise.
    return openCaptureSession();
  }, [callEmbed]);

  const selectedRoom = useSelectedRoom();
  const chat = useAtomValue(callChatAtom);
  const screenSize = useScreenSizeContext();

  const chatOnlyView = chat && screenSize !== ScreenSize.Desktop;

  const callVisible = callEmbed && selectedRoom === callEmbed.roomId && joined && !chatOnlyView;

  return (
    <CallEmbedContextProvider value={callEmbed}>
      {callEmbed && <CallUtils embed={callEmbed} />}
      {callEmbed && <CallPermissionPrompt embed={callEmbed} />}
      <CallEmbedRefContextProvider value={callEmbedRef}>
        <IncomingCallListener callEmbed={callEmbed} joined={joined} />
        {children}
      </CallEmbedRefContextProvider>
      <div
        data-call-embed-container
        style={{
          visibility: callVisible ? undefined : 'hidden',
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '50%',
          // On a phone the page is an opaque layer at 1 (MobileSwipeBack), and
          // hid the call. The same level is enough: this comes later.
          zIndex: screenSize === ScreenSize.Mobile ? 1 : undefined,
        }}
        ref={callEmbedRef}
      />
    </CallEmbedContextProvider>
  );
}
