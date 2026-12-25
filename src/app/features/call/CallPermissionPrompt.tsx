import { useCallback, useEffect, useState } from 'react';
import { Box, Button, Header, Overlay, OverlayBackdrop, OverlayCenter, Text, config } from 'folds';
import { Dialog, DialogActions, DialogTitle } from '../../components/dialog';
import { FocusTrap } from '../../components/focus-trap';
import { useBlockedPermission } from '../../hooks/useBlockedPermission';
import { CallEmbed } from '../../plugins/call';
import { CallControlEvent } from '../../plugins/call/CallControl';
import { CaptureSource, allowedSources } from '../../plugins/call/captureFailures';
import { stopPropagation } from '../../utils/keyboard';
import { isBlockedAfterRefusal } from '../../utils/system-permissions';

type BlockedCaptureDialogProps = {
  sources: CaptureSource[];
  onAllowed: (sources: CaptureSource[]) => void;
  onClose: () => void;
};

function BlockedCaptureDialog({ sources, onAllowed, onClose }: BlockedCaptureDialogProps) {
  // Both are on the same settings page, so one of them opens it for both.
  const { openSettings } = useBlockedPermission(sources[0], () => {
    allowedSources(sources).then((allowed) => {
      if (allowed.length > 0) onAllowed(allowed);
      onClose();
    });
  });

  const names = sources.join(' and ');

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            onDeactivate: onClose,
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
                <DialogTitle size="H4">
                  {names.charAt(0).toUpperCase() + names.slice(1)} off
                </DialogTitle>
              </Box>
            </Header>
            <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
              <Text priority="400" size="T300">
                You are in the call without your {names}. Prinny was refused access, and Android
                will not ask again. Open the settings and allow it under Permissions.
              </Text>
              <DialogActions onCancel={onClose}>
                <Button variant="Primary" onClick={openSettings}>
                  <Text size="B400">Open settings</Text>
                </Button>
              </DialogActions>
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}

/** Offers Android's settings when a call wants a microphone or camera Android no longer asks about. */
export function CallPermissionPrompt({ embed }: { embed: CallEmbed }) {
  const [blocked, setBlocked] = useState<CaptureSource[]>([]);

  useEffect(() => {
    let live = true;
    const handleRefused = async (sources: CaptureSource[]) => {
      const checks = await Promise.all(sources.map(isBlockedAfterRefusal));
      if (!live) return;
      setBlocked(sources.filter((_, i) => checks[i]));
    };
    embed.control.on(CallControlEvent.CaptureRefused, handleRefused);
    return () => {
      live = false;
      embed.control.off(CallControlEvent.CaptureRefused, handleRefused);
    };
  }, [embed]);

  const handleClose = useCallback(() => setBlocked([]), []);

  if (blocked.length === 0) return null;

  return (
    <BlockedCaptureDialog
      sources={blocked}
      onAllowed={(sources) => embed.control.turnOn(sources)}
      onClose={handleClose}
    />
  );
}
