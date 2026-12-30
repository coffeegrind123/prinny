import { MouseEvent, RefObject, useCallback, useMemo, useRef, useState } from 'react';
import { Box, config, Icon, Icons, PopOut, RectCords, Text, toRem } from 'folds';
import { FocusTrap } from '../focus-trap';
import { Menu, MenuItem } from '../menu';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { clipboardCanHoldImages } from '../../utils/copyImage';
import { stopPropagation } from '../../utils/keyboard';

export type StageMenuState = {
  anchor?: RectCords;
  /** For the viewer's focus trap: the menu is in a portal, so a click in it looks like one outside. */
  openRef: RefObject<boolean>;
  close: () => void;
  /** Whether this click only closed the menu, and must not also act on the stage. */
  takeDismissClick: () => boolean;
  /** Spread on the surface over the stage. */
  handlers: {
    onContextMenu: (evt: MouseEvent<HTMLElement>) => void;
    onPointerDown: () => void;
  };
};

/**
 * The right-click menu of a viewer's stage.
 *
 * The browser's own menu is no use here: the surface that takes the gestures covers the picture, so
 * its "Save as" saves the page. On the picture itself it would name the file after a blob's UUID.
 */
export const useStageMenu = (): StageMenuState => {
  const [anchor, setAnchor] = useState<RectCords>();
  const openRef = useRef(false);
  const dismissedRef = useRef(false);

  const close = useCallback(() => {
    openRef.current = false;
    setAnchor(undefined);
  }, []);

  const takeDismissClick = useCallback(() => {
    const dismissed = dismissedRef.current;
    dismissedRef.current = false;
    return dismissed;
  }, []);

  const handlers = useMemo(
    () => ({
      onContextMenu: (evt: MouseEvent<HTMLElement>) => {
        evt.preventDefault();
        openRef.current = true;
        setAnchor({ x: evt.clientX, y: evt.clientY, width: 0, height: 0 });
      },
      // Runs before the mousedown on which the menu's focus trap closes it.
      onPointerDown: () => {
        dismissedRef.current = openRef.current;
      },
    }),
    [],
  );

  return { anchor, openRef, close, takeDismissClick, handlers };
};

function CopyImageItem({ copy, onClose }: { copy: () => Promise<void>; onClose: () => void }) {
  const [state, run] = useAsyncCallback(
    useCallback(async () => {
      await copy();
      onClose();
    }, [copy, onClose]),
  );
  const copying = state.status === AsyncStatus.Loading;

  return (
    <>
      <MenuItem
        size="300"
        after={<Icon size="100" src={Icons.Photo} />}
        radii="300"
        disabled={copying}
        // The failure is shown from `state`; unhandled it would also be logged as uncaught.
        onClick={() => run().catch(() => undefined)}
      >
        <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
          {copying ? 'Copying Image…' : 'Copy Image'}
        </Text>
      </MenuItem>
      {state.status === AsyncStatus.Error && (
        <Text size="T200" role="alert" style={{ padding: `0 ${config.space.S200}` }}>
          Could not copy the image.
        </Text>
      )}
    </>
  );
}

type StageMenuProps = {
  menu: StageMenuState;
  saveLabel: string;
  saveDisabled?: boolean;
  onSave: () => void;
  /** Left out where there is no still picture to copy. */
  onCopyImage?: () => Promise<void>;
};
export function StageMenu({ menu, saveLabel, saveDisabled, onSave, onCopyImage }: StageMenuProps) {
  const { anchor, close } = menu;
  if (!anchor) return null;

  return (
    <PopOut
      anchor={anchor}
      position="Bottom"
      align="Start"
      offset={0}
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: close,
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu style={{ minWidth: toRem(180) }}>
            <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
              <MenuItem
                size="300"
                after={<Icon size="100" src={Icons.Download} />}
                radii="300"
                disabled={saveDisabled}
                onClick={() => {
                  onSave();
                  close();
                }}
              >
                <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                  {saveLabel}
                </Text>
              </MenuItem>
              {onCopyImage && clipboardCanHoldImages() && (
                <CopyImageItem copy={onCopyImage} onClose={close} />
              )}
            </Box>
          </Menu>
        </FocusTrap>
      }
    />
  );
}
