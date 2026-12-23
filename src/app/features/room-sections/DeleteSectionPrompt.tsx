import { useCallback } from 'react';
import { FocusTrap } from '../../components/focus-trap';
import {
  Box,
  Button,
  Header,
  Icon,
  IconButton,
  Icons,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Spinner,
  Text,
  color,
  config,
} from 'folds';
import { Dialog, DialogActions, DialogTitle } from '../../components/dialog';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { useSectionActions } from '../../hooks/useRoomSections';
import { stopPropagation } from '../../utils/keyboard';
import { errorMessage } from '../../utils/errorMessage';
import { SectionTag } from '../../utils/roomSections';
import { useAlive } from '../../hooks/useAlive';

type DeleteSectionPromptProps = {
  tag: SectionTag;
  name: string;
  roomCount: number;
  requestClose: () => void;
};

/** Element's RemoveSectionDialog: confirm, and say where the rooms go. */
export function DeleteSectionPrompt({
  tag,
  name,
  roomCount,
  requestClose,
}: DeleteSectionPromptProps) {
  const actions = useSectionActions();
  const alive = useAlive();

  const [removeState, remove] = useAsyncCallback<number, Error, []>(
    useCallback(async () => (await actions.remove(tag)).length, [actions, tag]),
  );
  const removing = removeState.status === AsyncStatus.Loading;

  const handleRemove = () => {
    remove()
      .then((failed) => {
        if (failed === 0 && alive()) requestClose();
      })
      .catch(() => undefined);
  };

  const failed = removeState.status === AsyncStatus.Success ? removeState.data : 0;

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: requestClose,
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
                <DialogTitle size="H4" truncate>
                  Remove Section
                </DialogTitle>
              </Box>
              <IconButton size="300" onClick={requestClose} radii="300" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
              <Box direction="Column" gap="200">
                <Text priority="400">
                  Remove the section <b>{name}</b>?
                  {roomCount === 1 && ' Its room goes back to the main list; you stay in it.'}
                  {roomCount > 1 &&
                    ` Its ${roomCount} rooms go back to the main list; you stay in them.`}
                </Text>
                {removeState.status === AsyncStatus.Error && (
                  <Text style={{ color: color.Critical.Main }} size="T300">
                    Could not remove the section. {errorMessage(removeState.error)}
                  </Text>
                )}
                {failed > 0 && (
                  <Text style={{ color: color.Critical.Main }} size="T300">
                    The section is gone, but {failed} {failed === 1 ? 'room keeps' : 'rooms keep'}{' '}
                    its tag. They show in the main list anyway.
                  </Text>
                )}
              </Box>
              <DialogActions onCancel={requestClose}>
                <Button
                  variant="Critical"
                  onClick={handleRemove}
                  aria-disabled={removing}
                  before={
                    removing ? <Spinner fill="Solid" variant="Critical" size="200" /> : undefined
                  }
                >
                  <Text size="B400">{removing ? 'Removing...' : 'Remove'}</Text>
                </Button>
              </DialogActions>
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
