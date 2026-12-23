import { CSSProperties, MouseEvent, ReactNode, useEffect, useRef } from 'react';

import { MenuItem } from '../../menu';

type AutocompleteItemProps = {
  active: boolean;
  onSelect: () => void;
  before?: ReactNode;
  after?: ReactNode;
  style?: CSSProperties;
  children: ReactNode;
};

/** One suggestion of an autocomplete menu; the active one is what Enter and Tab accept. */
export function AutocompleteItem({ active, onSelect, children, ...props }: AutocompleteItemProps) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (active) {
      ref.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [active]);

  return (
    <MenuItem
      ref={ref}
      as="button"
      radii="300"
      tabIndex={-1}
      aria-pressed={active}
      // A click must not take focus from the editor.
      onMouseDown={(evt: MouseEvent) => evt.preventDefault()}
      onClick={onSelect}
      {...props}
    >
      {children}
    </MenuItem>
  );
}
