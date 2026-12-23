import { MouseEventHandler, useState } from 'react';
import { Box, Button, Icon, Icons, PopOut, RectCords, Text, config } from 'folds';
import { Menu, MenuItem } from '../../../components/menu';
import { FocusTrap } from '../../../components/focus-trap';
import type { SegmentOption } from '../../../components/segmented-picker';
import { stopPropagation } from '../../../utils/keyboard';

export type Option<T extends string> = SegmentOption<T>;

type OptionPickerProps<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
};

export function OptionPicker<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: OptionPickerProps<T>) {
  const [anchor, setAnchor] = useState<RectCords>();
  const name = options.find((option) => option.value === value)?.name ?? value;

  const handleOpen: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setAnchor(evt.currentTarget.getBoundingClientRect());
  };

  return (
    <PopOut
      anchor={anchor}
      offset={5}
      position="Bottom"
      align="End"
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: () => setAnchor(undefined),
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu>
            <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
              {options.map((option) => (
                <MenuItem
                  key={option.value}
                  size="300"
                  variant={option.value === value ? 'Primary' : 'Surface'}
                  radii="300"
                  onClick={() => {
                    onChange(option.value);
                    setAnchor(undefined);
                  }}
                >
                  <Text size="T300">{option.name}</Text>
                </MenuItem>
              ))}
            </Box>
          </Menu>
        </FocusTrap>
      }
    >
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        aria-label={`${label}: ${name}`}
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        disabled={disabled}
        onClick={handleOpen}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
      >
        <Text size="T300">{name}</Text>
      </Button>
    </PopOut>
  );
}
