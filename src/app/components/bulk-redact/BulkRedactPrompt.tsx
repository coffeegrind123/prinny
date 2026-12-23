import { useEffect, useMemo, useState } from 'react';
import { FocusTrap } from '../focus-trap';
import { IEvent, Room } from 'matrix-js-sdk';
import {
  Overlay,
  OverlayCenter,
  OverlayBackdrop,
  Header,
  config,
  Box,
  Text,
  IconButton,
  Icon,
  Icons,
  color,
  Button,
  Spinner,
  Chip,
  Input,
} from 'folds';
import { Checkbox } from '../labelled-control';
import { Dialog, DialogActions, DialogTitle } from '../dialog';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { stopPropagation } from '../../utils/keyboard';
import { errorMessage } from '../../utils/errorMessage';
import { RedactProgress, redactEvents, scanRedactableEvents } from '../../utils/bulkRedact';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How far back to look. `ms` 0 means the whole room. */
const PERIODS = [
  { label: '1 hour', phrase: 'in the last hour', ms: HOUR },
  { label: '24 hours', phrase: 'in the last 24 hours', ms: DAY },
  { label: '7 days', phrase: 'in the last 7 days', ms: 7 * DAY },
  { label: '30 days', phrase: 'in the last 30 days', ms: 30 * DAY },
  { label: 'All time', phrase: 'in this room', ms: 0 },
] as const;

const DEFAULT_PERIOD = 1;

type Scan =
  | { status: 'scanning'; scanned: number }
  | { status: 'ready'; events: IEvent[] }
  | { status: 'error'; error: unknown };

type Removal =
  | { status: 'idle' }
  | { status: 'running'; progress: RedactProgress }
  | { status: 'done'; removed: number; failed: number; firstError?: unknown };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type BulkRedactPromptProps = {
  room: Room;
  userId: string;
  displayName: string;
  onClose: () => void;
};

/**
 * "Remove recent messages", as Element's BulkRedactDialog: counts what a
 * member sent and redacts it after a confirm. Element counts only what the
 * client has loaded; this asks the server for a chosen period instead, so the
 * count does not depend on how far the timeline was scrolled.
 */
export function BulkRedactPrompt({ room, userId, displayName, onClose }: BulkRedactPromptProps) {
  const mx = useMatrixClient();
  const [periodIndex, setPeriodIndex] = useState(DEFAULT_PERIOD);
  const [keepState, setKeepState] = useState(true);
  const [reason, setReason] = useState('');
  const [scan, setScan] = useState<Scan>({ status: 'scanning', scanned: 0 });
  const [removal, setRemoval] = useState<Removal>({ status: 'idle' });

  const period = PERIODS[periodIndex];

  useEffect(() => {
    const controller = new AbortController();
    setScan({ status: 'scanning', scanned: 0 });

    scanRedactableEvents(
      mx,
      room.roomId,
      { senders: [userId] },
      {
        since: period.ms === 0 ? 0 : Date.now() - period.ms,
        signal: controller.signal,
        onProgress: ({ scanned }) => setScan({ status: 'scanning', scanned }),
      },
    )
      .then((events) => {
        if (!controller.signal.aborted) {
          setScan({ status: 'ready', events });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setScan({ status: 'error', error });
        }
      });

    return () => controller.abort();
  }, [mx, room.roomId, userId, period.ms]);

  const toRemove = useMemo(
    () =>
      scan.status === 'ready'
        ? scan.events.filter((event) => !(keepState && event.state_key !== undefined))
        : [],
    [scan, keepState],
  );

  const running = removal.status === 'running';
  const finished = removal.status === 'done';
  const locked = running || finished;

  const remove = async () => {
    const ids = toRemove.map((event) => event.event_id);
    setRemoval({ status: 'running', progress: { done: 0, total: ids.length, failed: 0 } });

    // Keeps going if the dialog is closed; the state updates then go nowhere.
    const failures = await redactEvents(mx, room.roomId, ids, reason.trim() || undefined, (p) =>
      setRemoval({ status: 'running', progress: p }),
    );
    setRemoval({
      status: 'done',
      removed: ids.length - failures.length,
      failed: failures.length,
      firstError: failures[0]?.error,
    });
  };

  let summary: string;
  if (scan.status === 'scanning') {
    summary = `Looking for messages by ${displayName} ${period.phrase}... (${scan.scanned} checked)`;
  } else if (scan.status === 'error') {
    summary = `Could not look through the room. ${errorMessage(scan.error)}`;
  } else if (scan.events.length === 0) {
    summary = `No messages by ${displayName} ${period.phrase}. Try a longer period.`;
  } else if (toRemove.length === 0) {
    summary = `${displayName} has only system messages ${period.phrase}, and those are kept.`;
  } else {
    summary = `You are about to remove ${plural(toRemove.length, 'message')} by ${displayName} ${
      period.phrase
    }. This removes them for everyone in the room and cannot be undone.`;
  }

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: onClose,
            clickOutsideDeactivates: !running,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Dialog variant="Surface">
            <Header
              style={{
                padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
                borderBottomWidth: config.borderWidth.B300,
              }}
              variant="Surface"
              size="500"
            >
              <Box grow="Yes">
                <DialogTitle size="H4">Remove recent messages</DialogTitle>
              </Box>
              <IconButton size="300" onClick={onClose} radii="300" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
              <Box direction="Column" gap="100">
                <Text size="L400">Period</Text>
                <Box gap="100" wrap="Wrap">
                  {PERIODS.map((p, index) => (
                    <Chip
                      key={p.label}
                      variant={index === periodIndex ? 'Primary' : 'SurfaceVariant'}
                      aria-pressed={index === periodIndex}
                      radii="Pill"
                      disabled={locked}
                      onClick={() => setPeriodIndex(index)}
                    >
                      <Text size="T200">{p.label}</Text>
                    </Chip>
                  ))}
                </Box>
              </Box>

              <Text
                priority="400"
                size="T300"

                style={scan.status === 'error' ? { color: color.Critical.Main } : undefined}
              >
                {summary}
              </Text>

              <Box as="label" alignItems="Start" gap="200" style={{ cursor: 'pointer' }}>
                <Checkbox
                  size="300"
                  variant="Primary"
                  checked={keepState}
                  onClick={() => setKeepState((v) => !v)}
                  readOnly
                  disabled={locked}
                />
                <Box direction="Column">
                  <Text size="T300">Keep system messages</Text>
                  <Text size="T200" priority="300">
                    Uncheck to also remove their membership and profile changes.
                  </Text>
                </Box>
              </Box>

              <Box direction="Column" gap="100">
                <Text size="L400">Reason</Text>
                <Input
                  aria-label="Reason"
                  placeholder="Optional, shown with each removed message"
                  value={reason}
                  onChange={(evt) => setReason(evt.currentTarget.value)}
                  variant="Background"
                  size="400"
                  radii="300"
                  disabled={locked}
                />
              </Box>

              {removal.status === 'running' && (
                <Text size="T300">
                  Removed {removal.progress.done - removal.progress.failed} of{' '}
                  {removal.progress.total}... A large number can take a while. You can close this
                  dialog, but keep the app open until it finishes.
                </Text>
              )}
              {removal.status === 'done' && (
                <Text
                  size="T300"

                  style={{ color: removal.failed > 0 ? color.Critical.Main : color.Success.Main }}
                >
                  Removed {plural(removal.removed, 'message')}.
                  {removal.failed > 0 &&
                    ` ${removal.failed} could not be removed: ${errorMessage(removal.firstError)}`}
                </Text>
              )}

              {finished ? (
                <Button type="button" variant="Secondary" onClick={onClose}>
                  <Text size="B400">Close</Text>
                </Button>
              ) : (
                <DialogActions onCancel={onClose}>
                  <Button
                    type="button"
                    variant="Critical"
                    disabled={scan.status !== 'ready' || toRemove.length === 0 || running}
                    onClick={() => {
                      remove().catch(() => undefined);
                    }}
                    before={
                      running ? <Spinner fill="Solid" variant="Critical" size="200" /> : undefined
                    }
                  >
                    <Text size="B400">
                      {running ? 'Removing...' : `Remove ${plural(toRemove.length, 'message')}`}
                    </Text>
                  </Button>
                </DialogActions>
              )}
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
