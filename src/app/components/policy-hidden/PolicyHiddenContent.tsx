import { ReactNode, useState } from 'react';
import { Box, Icon, Icons, Text, color, config } from 'folds';
import { MatrixEvent } from 'matrix-js-sdk';
import { useSenderPolicyMatch } from '../../hooks/usePolicyLists';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { isPolicyRevealed, revealPolicyHidden } from './revealed';
import { PolicyKind } from '../../utils/policyLists';

type PolicyHiddenContentProps = {
  children: ReactNode;
} & (
  | { mEvent: MatrixEvent }
  /** For raw events (the Inbox notifications page), which are not MatrixEvents. */
  | { roomId: string; eventId: string; sender?: string }
);

/**
 * Shows `children` unless the sender (or their server) is banned by a subscribed policy list,
 * in which case a placeholder with a Show button stands in, as in Element. Your own messages
 * are never hidden. The choice to show is remembered per event.
 */
export function PolicyHiddenContent(props: PolicyHiddenContentProps) {
  const { children } = props;
  const mx = useMatrixClient();
  const sender = 'mEvent' in props ? props.mEvent.getSender() : props.sender;
  const roomId = ('mEvent' in props ? props.mEvent.getRoomId() : props.roomId) ?? '';
  const eventId = ('mEvent' in props ? props.mEvent.getId() : props.eventId) ?? '';
  const senderId = sender === mx.getUserId() ? undefined : sender;
  const match = useSenderPolicyMatch(senderId);
  const [revealed, setRevealed] = useState(() => isPolicyRevealed(roomId, eventId));

  if (!match || revealed) {
    return <>{children}</>;
  }

  const handleShow = () => {
    revealPolicyHidden(roomId, eventId);
    setRevealed(true);
  };

  const by = match.rule.kind === PolicyKind.Server ? 'their server' : 'them';
  return (
    <Text as="div" size="T300">
      <Box
        as="span"
        alignItems="Center"
        gap="100"
        style={{ color: color.Warning.Main, opacity: config.opacity.P300 }}
        data-policy-hidden=""
      >
        <Icon size="50" src={Icons.EyeBlind} />
        <i>
          Hidden: a policy list you use bans {by}
          {match.rule.reason ? ` (${match.rule.reason})` : ''}.{' '}
        </i>
        <button
          type="button"
          onClick={(evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            handleShow();
          }}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'inherit',
            textDecoration: 'underline',
            cursor: 'pointer',
            font: 'inherit',
          }}
        >
          Show
        </button>
      </Box>
    </Text>
  );
}
