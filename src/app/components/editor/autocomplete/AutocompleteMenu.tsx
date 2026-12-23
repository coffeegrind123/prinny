import { ReactNode, useEffect, useRef } from 'react';
import { Header, Scroll, config } from 'folds';
import { Menu, MenuKind } from '../../menu';

import * as css from './AutocompleteMenu.css';

type AutocompleteMenuProps = {
  requestClose: () => void;
  headerContent: ReactNode;
  children: ReactNode;
};

/**
 * The suggestion list under the editor. Focus never enters it: the active suggestion is moved
 * and accepted from the editor (`useAutocompleteNavigation`), so typing keeps refining the query.
 */
export function AutocompleteMenu({ headerContent, requestClose, children }: AutocompleteMenuProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // A press anywhere outside the menu closes it.
  useEffect(() => {
    const handlePointerDown = (evt: PointerEvent) => {
      if (evt.target instanceof Node && containerRef.current?.contains(evt.target)) {
        return;
      }
      requestClose();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [requestClose]);

  return (
    <div className={css.AutocompleteMenuBase}>
      <div className={css.AutocompleteMenuContainer} ref={containerRef}>
        <Menu kind={MenuKind.Plain} className={css.AutocompleteMenu}>
          <Header className={css.AutocompleteMenuHeader} size="400">
            {headerContent}
          </Header>
          <Scroll style={{ flexGrow: 1 }}>
            <div style={{ padding: config.space.S200 }}>{children}</div>
          </Scroll>
        </Menu>
      </div>
    </div>
  );
}
