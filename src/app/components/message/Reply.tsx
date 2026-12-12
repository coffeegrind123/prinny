import { Box, Icon, Icons, Text, as, color, toRem } from 'folds';
import { EventTimelineSet, Room } from 'matrix-js-sdk';
import { MouseEventHandler, ReactNode, useCallback, useMemo } from 'react';
import parse from 'html-react-parser';
import classNames from 'classnames';
import {
  getMemberDisplayName,
  trimReplyFromBody,
  trimReplyFromFormattedBody,
} from '../../utils/room';
import { getMxIdLocalPart } from '../../utils/matrix';
import { LinePlaceholder } from './placeholder';
import { randomNumberBetween } from '../../utils/common';
import * as css from './Reply.css';
import { MessageBadEncryptedContent, MessageDeletedContent, MessageFailedContent } from './content';
import {
  LINKIFY_OPTS,
  getReactCustomHtmlParser,
  scaleSystemEmoji,
} from '../../plugins/react-custom-html-parser';
import { sanitizeReplyPreviewHtml } from '../../utils/sanitize';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useMediaAutoLoad } from '../../hooks/useMediaPreview';
import { useRoomEvent } from '../../hooks/useRoomEvent';
import colorMXID from '../../../util/colorMXID';
import { contentForDisplay, getPerMessageProfile } from '../../utils/perMessageProfile';
import { GetMemberPowerTag } from '../../hooks/useMemberPowerTag';
import { stripUnsafeTextChars } from '../../utils/unsafeText';
import { replyPreviewText } from '../../utils/replyPreview';

type ReplyLayoutProps = {
  userColor?: string;
  username?: ReactNode;
};
export const ReplyLayout = as<'div', ReplyLayoutProps>(
  ({ username, userColor, className, children, ...props }, ref) => (
    <Box
      className={classNames(css.Reply, className)}
      alignItems="Center"
      gap="100"
      {...props}
      ref={ref}
    >
      <Box style={{ color: userColor, maxWidth: toRem(200) }} alignItems="Center" shrink="No">
        <Icon size="100" src={Icons.ReplyArrow} />
        {username}
      </Box>
      <Box grow="Yes" className={css.ReplyContent}>
        {children}
      </Box>
    </Box>
  ),
);

export const ThreadIndicator = as<'div'>(({ ...props }, ref) => (
  <Box
    shrink="No"
    className={css.ThreadIndicator}
    alignItems="Center"
    gap="100"
    {...props}
    ref={ref}
  >
    <Icon size="50" src={Icons.Thread} />
    <Text size="L400">Thread</Text>
  </Box>
));

type ReplyProps = {
  room: Room;
  timelineSet?: EventTimelineSet | undefined;
  replyEventId: string;
  threadRootId?: string | undefined;
  onClick?: MouseEventHandler | undefined;
  getMemberPowerTag?: GetMemberPowerTag;
  accessibleTagColors?: Map<string, string>;
  legacyUsernameColor?: boolean;
};

export const Reply = as<'div', ReplyProps>(
  (
    {
      room,
      timelineSet,
      replyEventId,
      threadRootId,
      onClick,
      getMemberPowerTag,
      accessibleTagColors,
      legacyUsernameColor,
      ...props
    },
    ref,
  ) => {
    const mx = useMatrixClient();
    const useAuthentication = useMediaAuthentication();
    const mediaAutoLoad = useMediaAutoLoad(room);
    const placeholderWidth = useMemo(() => randomNumberBetween(40, 400), []);
    const getFromLocalTimeline = useCallback(
      () => timelineSet?.findEventById(replyEventId),
      [timelineSet, replyEventId],
    );
    const replyEvent = useRoomEvent(room, replyEventId, getFromLocalTimeline);

    const replyContent = replyEvent ? contentForDisplay(replyEvent.getContent()) : undefined;
    // Any event type can be replied to, and only m.room.message has its body checked by servers:
    // a non-string body reached trimReplyFromBody's `body.match` and took the timeline down.
    const { body: rawBody, formatted_body: formattedBody } = replyContent ?? {};
    const body = typeof rawBody === 'string' ? rawBody : undefined;
    const profileName = replyEvent
      ? getPerMessageProfile(replyEvent.getContent())?.displayname
      : undefined;
    const sender = replyEvent?.getSender();
    const powerTag = sender ? getMemberPowerTag?.(sender) : undefined;
    const tagColor = powerTag?.color ? accessibleTagColors?.get(powerTag.color) : undefined;

    const usernameColor = legacyUsernameColor ? colorMXID(sender ?? replyEventId) : tagColor;

    const fallbackBody = replyEvent?.isRedacted() ? (
      <MessageDeletedContent />
    ) : (
      <MessageFailedContent />
    );

    const badEncryption = replyEvent?.getContent().msgtype === 'm.bad.encrypted';

    /**
     * A custom emoji is an `<img data-mx-emoticon>` in the formatted body and a
     * bare `:shortcode:` in the plain one, so a chip built from the plain body
     * shows the shortcode — and a message that is *only* an emoji shows nothing
     * a reader recognises at all. Rendering the markup is worth it for exactly
     * that case, so it is the only case that pays for the parse: everything
     * else keeps the cheap plain-text path.
     */
    const emoticonHtml =
      typeof formattedBody === 'string' && /<img\b[^>]*\bdata-mx-emoticon\b/i.test(formattedBody)
        ? formattedBody
        : undefined;

    const htmlParserOpts = useMemo(
      () =>
        emoticonHtml
          ? getReactCustomHtmlParser(mx, room.roomId, {
              linkifyOpts: LINKIFY_OPTS,
              useAuthentication,
              mediaPreviews: mediaAutoLoad,
            })
          : undefined,
      [emoticonHtml, mx, room.roomId, useAuthentication, mediaAutoLoad],
    );

    let bodyJSX: ReactNode = fallbackBody;
    if (emoticonHtml && htmlParserOpts) {
      bodyJSX = parse(
        sanitizeReplyPreviewHtml(trimReplyFromFormattedBody(stripUnsafeTextChars(emoticonHtml))),
        htmlParserOpts,
      );
    } else if (body) {
      // Mentions named as in the timeline, not shown as user IDs (the plain body's form).
      const preview = replyPreviewText(room, body, formattedBody) || trimReplyFromBody(body);
      bodyJSX = scaleSystemEmoji(stripUnsafeTextChars(preview));
    }

    return (
      <Box direction="Row" gap="200" alignItems="Center" {...props} ref={ref}>
        {threadRootId && (
          <ThreadIndicator as="button" data-event-id={threadRootId} onClick={onClick} />
        )}
        <ReplyLayout
          as="button"
          userColor={usernameColor}
          username={
            sender && (
              <Text size="T300" truncate>
                <b>
                  {profileName ?? getMemberDisplayName(room, sender) ?? getMxIdLocalPart(sender)}
                </b>
              </Text>
            )
          }
          data-event-id={replyEventId}
          onClick={onClick}
        >
          {replyEvent !== undefined ? (
            <Text size="T300" truncate>
              {badEncryption ? (
                <MessageBadEncryptedContent failureCode={replyEvent?.decryptionFailureReason} />
              ) : (
                bodyJSX
              )}
            </Text>
          ) : (
            <LinePlaceholder
              style={{
                backgroundColor: color.SurfaceVariant.ContainerActive,
                width: toRem(placeholderWidth),
                maxWidth: '100%',
              }}
            />
          )}
        </ReplyLayout>
      </Box>
    );
  },
);
