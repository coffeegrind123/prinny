import { ComponentProps, createContext, KeyboardEvent, useContext } from 'react';
import classNames from 'classnames';
// eslint-disable-next-line no-restricted-imports -- this is the wrapper the rule points to
import { as, Menu as BaseMenu, MenuItem as BaseMenuItem } from 'folds';
import { useOpener } from '../focus-trap';
import { menuKeyTarget } from './menuKeys';
import * as css from './styles.css';

export enum MenuKind {
  /** Rows to pick from, and nothing else. */
  Menu = 'menu',
  /** Fields, text or a list to scroll: a small dialog that hangs from its opener. */
  Panel = 'panel',
  /** The look only, for a bar or a list that is part of the page. */
  Plain = 'plain',
}

/** False again inside a dialog opened from a menu: its rows are plain buttons. */
export const InMenuContext = createContext(false);

const ITEMS = '[role^=menuitem]:not(:disabled, [aria-disabled=true])';

const handleKeys = (evt: KeyboardEvent<HTMLElement>) => {
  const target = evt.target as HTMLElement;
  if (evt.ctrlKey || evt.metaKey || evt.altKey || evt.nativeEvent.isComposing) return;
  if (target.matches('input, textarea, [contenteditable=true]')) return;
  // A menu opened from a row of this one is its child in React, but not in the page.
  if (!evt.currentTarget.contains(target)) return;

  const items = [...evt.currentTarget.querySelectorAll<HTMLElement>(ITEMS)].filter((item) =>
    item.checkVisibility(),
  );
  const next = menuKeyTarget(
    evt.key,
    items.map((item) => item.textContent || item.getAttribute('aria-label') || ''),
    items.indexOf(target),
  );
  if (next === undefined) return;
  evt.preventDefault();
  // Bare letters are also shortcuts for the message under the pointer.
  evt.stopPropagation();
  items[next].focus();
};

const openerName = (opener: HTMLElement | undefined): string | undefined =>
  opener?.getAttribute('aria-label') || opener?.textContent?.trim().slice(0, 80) || undefined;

/**
 * folds' Menu, announced as what it is. A menu is named after the control that opened it; a panel
 * says its own name.
 */
export const Menu = as<
  'div',
  Pick<ComponentProps<typeof BaseMenu>, 'variant'> &
    ({ kind?: MenuKind.Menu | MenuKind.Plain } | { kind: MenuKind.Panel; 'aria-label': string })
>(({ kind = MenuKind.Menu, className, onKeyDown, ...props }, ref) => {
  const opener = useOpener();

  if (kind === MenuKind.Plain) {
    return (
      <InMenuContext.Provider value={false}>
        <BaseMenu className={className} onKeyDown={onKeyDown} {...props} ref={ref} />
      </InMenuContext.Provider>
    );
  }
  const isMenu = kind === MenuKind.Menu;
  return (
    <InMenuContext.Provider value={isMenu}>
      <BaseMenu
        role={isMenu ? 'menu' : 'dialog'}
        aria-label={isMenu ? (openerName(opener) ?? 'Options') : undefined}
        tabIndex={-1}
        className={classNames(css.Overlay, className)}
        onKeyDown={(evt: KeyboardEvent<HTMLDivElement>) => {
          onKeyDown?.(evt);
          if (isMenu && !evt.defaultPrevented) handleKeys(evt);
        }}
        {...props}
        ref={ref}
      />
    </InMenuContext.Provider>
  );
});

/** The role a control has inside a menu: `aria-pressed` marks the picked one of a set. */
export const useMenuItemProps = (pressed?: boolean | 'true' | 'false' | 'mixed') => {
  const inMenu = useContext(InMenuContext);
  if (!inMenu) return { 'aria-pressed': pressed };
  if (pressed === undefined) return { role: 'menuitem' };
  return {
    role: 'menuitemradio',
    'aria-checked': pressed,
    // What the picked row is styled by: folds knows only `aria-pressed`, which a menu item may
    // not have.
    'data-picked': pressed === true || pressed === 'true' || undefined,
  };
};

export const MenuItem: typeof BaseMenuItem = as<'button', ComponentProps<typeof BaseMenuItem>>(
  ({ 'aria-pressed': pressed, 'aria-expanded': expanded, className, ...props }, ref) => {
    const inMenu = useContext(InMenuContext);
    // A row that opens a submenu is pressed while it is open; that is no choice.
    const item = useMenuItemProps(expanded === undefined ? pressed : undefined);
    return (
      <BaseMenuItem
        aria-expanded={expanded}
        {...item}
        {...(inMenu && expanded !== undefined && pressed ? { 'data-picked': true } : {})}
        className={classNames(css.Item[props.variant ?? 'Surface'], className)}
        {...props}
        ref={ref}
      />
    );
  },
);
