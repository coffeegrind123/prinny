import { FormEventHandler, ReactNode, useCallback, useState } from 'react';
import { FocusTrap } from '../focus-trap';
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
} from 'folds';
import { Checkbox } from '../labelled-control';
import { Dialog, DialogActions, DialogTitle } from '../dialog';
import { ProseTextArea } from '../spellcheck';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { stopPropagation } from '../../utils/keyboard';
import { errorMessage } from '../../utils/errorMessage';
import { checkReportReason, REPORT_REASON_MAX } from '../../utils/report';

type ReportPromptProps = {
  title: string;
  description: ReactNode;
  /** Label of the optional follow-up (leave the room, block the user); unchecked by default. */
  followUpLabel?: string;
  /** Sends the report, then runs the follow-up when asked to. */
  onReport: (reason: string, followUp: boolean) => Promise<void>;
  onDone: () => void;
  onCancel: () => void;
};

/**
 * Report a room or a user to the reporter's homeserver.
 * The reason is required (as in Element) and capped at what Synapse accepts.
 */
export function ReportPrompt({
  title,
  description,
  followUpLabel,
  onReport,
  onDone,
  onCancel,
}: ReportPromptProps) {
  const [reason, setReason] = useState('');
  const [followUp, setFollowUp] = useState(false);
  const [invalid, setInvalid] = useState<string>();

  const [reportState, report] = useAsyncCallback<void, Error, [string, boolean]>(
    useCallback(async (r, f) => onReport(r, f), [onReport]),
  );
  const busy = reportState.status === AsyncStatus.Loading;
  const sent = reportState.status === AsyncStatus.Success;

  const handleSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    if (busy || sent) {
      return;
    }

    const checked = checkReportReason(reason);
    if ('error' in checked) {
      setInvalid(checked.error);
      return;
    }

    setInvalid(undefined);
    report(checked.reason, followUp)
      .then(() => {
        if (followUp) {
          onDone();
        }
      })
      .catch(() => undefined);
  };

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: sent ? onDone : onCancel,
            clickOutsideDeactivates: true,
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
                <DialogTitle size="H4">{title}</DialogTitle>
              </Box>
              <IconButton
                size="300"
                onClick={sent ? onDone : onCancel}
                radii="300"
                aria-label="Close"
              >
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box
              as="form"
              onSubmit={handleSubmit}
              style={{ padding: config.space.S400 }}
              direction="Column"
              gap="400"
            >
              <Text priority="400" size="T300">
                {description}
              </Text>
              <Box direction="Column" gap="100">
                <Text size="L400">Reason</Text>
                <ProseTextArea
                  aria-label="Reason"
                  name="reasonInput"
                  variant="Background"
                  rows={4}
                  resize="None"
                  maxLength={REPORT_REASON_MAX}
                  value={reason}
                  onChange={(evt) => setReason(evt.currentTarget.value)}
                  disabled={busy || sent}
                  required
                />
                {invalid && (
                  <Text style={{ color: color.Critical.Main }} size="T300">
                    {invalid}
                  </Text>
                )}
                {reportState.status === AsyncStatus.Error && (
                  <Text style={{ color: color.Critical.Main }} size="T300">
                    Failed to send the report. {errorMessage(reportState.error)}
                  </Text>
                )}
                {sent && (
                  <Text style={{ color: color.Success.Main }} size="T300">
                    Report sent to your server.
                  </Text>
                )}
              </Box>
              {followUpLabel && (
                <Box
                  as="label"
                  alignItems="Center"
                  gap="200"
                  style={{ cursor: busy || sent ? 'default' : 'pointer' }}
                >
                  <Checkbox
                    size="300"
                    variant="Critical"
                    checked={followUp}
                    onClick={() => setFollowUp((v) => !v)}
                    readOnly
                    disabled={busy || sent}
                  />
                  <Text size="T300">{followUpLabel}</Text>
                </Box>
              )}
              {sent ? (
                <Button type="button" variant="Secondary" onClick={onDone}>
                  <Text size="B400">Close</Text>
                </Button>
              ) : (
                <DialogActions onCancel={onCancel}>
                  <Button
                    type="submit"
                    variant="Critical"
                    before={
                      busy ? <Spinner fill="Solid" variant="Critical" size="200" /> : undefined
                    }
                    aria-disabled={busy}
                  >
                    <Text size="B400">{busy ? 'Sending...' : 'Send Report'}</Text>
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
