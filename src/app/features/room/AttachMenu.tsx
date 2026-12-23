import { MouseEventHandler, useState } from 'react';
import {
  Box,
  Icon,
  IconButton,
  IconSrc,
  Icons,
  PopOut,
  RectCords,
  Text,
  config,
  toRem,
} from 'folds';
import { Menu, MenuItem } from '../../components/menu';
import { FocusTrap } from '../../components/focus-trap';
import { stopPropagation } from '../../utils/keyboard';

export type AttachAction = { label: string; icon: IconSrc; onClick: () => void };

/** The composer's + as a menu of everything that can be added to a message. */
export function AttachMenu({ actions }: { actions: AttachAction[] }) {
  const [anchor, setAnchor] = useState<RectCords>();

  const handleOpen: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setAnchor(evt.currentTarget.getBoundingClientRect());
  };

  return (
    <PopOut
      anchor={anchor}
      position="Top"
      align="Start"
      offset={12}
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            // The caret goes to whatever the row opens, or back to the composer.
            returnFocusOnDeactivate: false,
            onDeactivate: () => setAnchor(undefined),
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu style={{ minWidth: toRem(200) }}>
            <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
              {actions.map(({ label, icon, onClick }) => (
                <MenuItem
                  key={label}
                  size="300"
                  radii="300"
                  before={<Icon size="100" src={icon} />}
                  onClick={() => {
                    setAnchor(undefined);
                    onClick();
                  }}
                >
                  <Text as="span" size="T300" truncate>
                    {label}
                  </Text>
                </MenuItem>
              ))}
            </Box>
          </Menu>
        </FocusTrap>
      }
    >
      <IconButton
        onClick={handleOpen}
        variant="SurfaceVariant"
        size="300"
        radii="300"
        aria-label="Attach"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
      >
        <Icon src={Icons.PlusCircle} />
      </IconButton>
    </PopOut>
  );
}
