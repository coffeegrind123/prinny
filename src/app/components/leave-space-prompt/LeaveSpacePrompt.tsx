import { useCallback, useEffect, useState } from 'react';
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
import { MatrixError } from 'matrix-js-sdk';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { stopPropagation } from '../../utils/keyboard';
import { getSpaceChildren } from '../../utils/room';
import { Membership } from '../../../types/matrix/room';
import { assertAllSucceeded, rateLimitedActions } from '../../utils/matrix';
import { leaveRoomExplicitly, markRoomsLeft } from '../../state/leftRooms';
import { errorMessage } from '../../utils/errorMessage';

type LeaveSpacePromptProps = {
  roomId: string;
  onDone: () => void;
  onCancel: () => void;
};
export function LeaveSpacePrompt({ roomId, onDone, onCancel }: LeaveSpacePromptProps) {
  const mx = useMatrixClient();
  // Unchecked by default: leaving a space is one click, and leaving every room
  // inside it is not undoable — an invite-only room you leave by accident may
  // not be rejoinable at all. The user opts in per leave.
  const [leaveRooms, setLeaveRooms] = useState(false);

  const [leaveState, leaveRoom] = useAsyncCallback<undefined, MatrixError, []>(
    useCallback(async () => {
      if (leaveRooms) {
        const space = mx.getRoom(roomId);
        if (space) {
          const childIds = getSpaceChildren(space).filter((childId) => {
            const room = mx.getRoom(childId);
            if (!room || room.isSpaceRoom()) return false;
            return room.getMyMembership() === Membership.Join;
          });
          // One account-data write for the whole batch; each leave below then
          // finds its mark already present.
          await markRoomsLeft(mx, [...childIds, roomId]);
          // A room that could not be left stops the space from being left too, so the error
          // shows and nothing is half done behind it.
          assertAllSucceeded(
            await rateLimitedActions(childIds, async (childId) => {
              await leaveRoomExplicitly(mx, childId);
            }),
          );
        }
      }
      await leaveRoomExplicitly(mx, roomId);
    }, [mx, roomId, leaveRooms]),
  );

  const handleLeave = () => {
    leaveRoom();
  };

  useEffect(() => {
    if (leaveState.status === AsyncStatus.Success) {
      onDone();
    }
  }, [leaveState, onDone]);

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: onCancel,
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
                <DialogTitle size="H4">Leave Space</DialogTitle>
              </Box>
              <IconButton size="300" onClick={onCancel} radii="300" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
              <Box direction="Column" gap="300">
                <Text priority="400">Are you sure you want to leave this space?</Text>
                <Box as="label" alignItems="Center" gap="200" style={{ cursor: 'pointer' }}>
                  <Checkbox
                    size="300"
                    variant="Primary"
                    checked={leaveRooms}
                    readOnly
                    onClick={() => setLeaveRooms((v) => !v)}
                    disabled={leaveState.status === AsyncStatus.Loading}
                  />
                  <Text size="T300">Also leave all rooms in this space</Text>
                </Box>
                {leaveState.status === AsyncStatus.Error && (
                  <Text style={{ color: color.Critical.Main }} size="T300">
                    Failed to leave space! {errorMessage(leaveState.error)}
                  </Text>
                )}
              </Box>
              <DialogActions onCancel={onCancel}>
                <Button
                  type="submit"
                  variant="Critical"
                  onClick={handleLeave}
                  before={
                    leaveState.status === AsyncStatus.Loading ? (
                      <Spinner fill="Solid" variant="Critical" size="200" />
                    ) : undefined
                  }
                  aria-disabled={
                    leaveState.status === AsyncStatus.Loading ||
                    leaveState.status === AsyncStatus.Success
                  }
                >
                  <Text size="B400">
                    {leaveState.status === AsyncStatus.Loading ? 'Leaving...' : 'Leave'}
                  </Text>
                </Button>
              </DialogActions>
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
