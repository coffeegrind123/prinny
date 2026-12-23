import { MouseEventHandler, useState } from 'react';
import { Box, config, IconButton, PopOut, RectCords, Text, Tooltip, TooltipProvider } from 'folds';
import { Checkbox } from '../../components/labelled-control';
import { Menu, MenuItem } from '../../components/menu';
import { FocusTrap } from '../../components/focus-trap';
import { useCallFullscreen } from './useCallFullscreen';
import { getMouseEventCords } from '../../utils/dom';
import { stopPropagation } from '../../utils/keyboard';

/**
 * Fullscreens the call view (see useCallFullscreen). Right-click chooses whether Full Screen
 * fills the whole screen or only the app window; the choice is a setting and stays.
 */
export function FullscreenButton() {
  const { active, windowed, toggle, toggleWindowed } = useCallFullscreen();
  const [cords, setCords] = useState<RectCords>();

  const handleContextMenu: MouseEventHandler = (evt) => {
    evt.preventDefault();
    setCords(getMouseEventCords(evt.nativeEvent));
  };

  return (
    <PopOut
      anchor={cords}
      position="Top"
      align="End"
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: () => setCords(undefined),
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu>
            <Box direction="Column" style={{ padding: config.space.S100 }}>
              <MenuItem
                size="300"
                variant="Surface"
                radii="300"
                role="menuitemcheckbox"
                aria-checked={windowed}
                onClick={() => {
                  toggleWindowed();
                  setCords(undefined);
                }}
                after={
                  <Checkbox
                    aria-hidden
                    size="200"
                    variant="Primary"
                    checked={windowed}
                    readOnly
                    tabIndex={-1}
                  />
                }
              >
                <Text size="B300" truncate style={{ flexGrow: 1 }}>
                  Full Screen in Window
                </Text>
              </MenuItem>
            </Box>
          </Menu>
        </FocusTrap>
      }
    >
      <TooltipProvider
        position="Top"
        align="End"
        delay={500}
        tooltip={
          <Tooltip>
            <Text size="T200">{active ? 'Exit Full Screen' : 'Full Screen'}</Text>
          </Tooltip>
        }
      >
        {(anchorRef) => (
          <IconButton
            ref={anchorRef}
            variant="Surface"
            fill="None"
            radii="400"
            size="400"
            onClick={toggle}
            onContextMenu={handleContextMenu}
            aria-label={active ? 'Exit full screen' : 'Full screen'}
            aria-pressed={active}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
              <path
                fill="currentColor"
                d="M4 6c0-1.1.9-2 2-2h3a1 1 0 0 0 0-2H6a4 4 0 0 0-4 4v3a1 1 0 0 0 2 0V6ZM4 18c0 1.1.9 2 2 2h3a1 1 0 1 1 0 2H6a4 4 0 0 1-4-4v-3a1 1 0 1 1 2 0v3ZM18 4a2 2 0 0 1 2 2v3a1 1 0 1 0 2 0V6a4 4 0 0 0-4-4h-3a1 1 0 1 0 0 2h3ZM20 18a2 2 0 0 1-2 2h-3a1 1 0 1 0 0 2h3a4 4 0 0 0 4-4v-3a1 1 0 1 0-2 0v3Z"
              />
            </svg>
          </IconButton>
        )}
      </TooltipProvider>
    </PopOut>
  );
}
