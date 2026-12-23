import classNames from 'classnames';
import { ComponentProps, createContext, forwardRef, useContext } from 'react';
import { Link } from 'react-router-dom';
import { as } from 'folds';
import * as css from './styles.css';

// The row is a plain div, which may not say it is selected. The link inside it
// can say it is the current page, so the row hands that down.
const NavSelectedContext = createContext(false);

export const NavItem = as<
  'div',
  {
    highlight?: boolean;
  } & css.RoomSelectorVariants
>(
  (
    {
      as: AsNavItem = 'div',
      className,
      highlight,
      variant,
      radii,
      children,
      'aria-selected': ariaSelected,
      ...props
    },
    ref,
  ) => {
    const selected = ariaSelected === true || ariaSelected === 'true';
    return (
      <AsNavItem
        className={classNames(css.NavItem({ variant, radii }), className)}
        data-highlight={highlight}
        data-selected={selected}
        {...props}
        ref={ref}
      >
        <NavSelectedContext.Provider value={selected}>{children}</NavSelectedContext.Provider>
      </AsNavItem>
    );
  },
);

export const NavLink = forwardRef<HTMLAnchorElement, ComponentProps<typeof Link>>(
  ({ className, ...props }, ref) => {
    const selected = useContext(NavSelectedContext);
    return (
      <Link
        className={classNames(css.NavLink, className)}
        aria-current={selected ? 'page' : undefined}
        {...props}
        ref={ref}
      />
    );
  },
);

export const NavButton = as<'button'>(
  ({ as: AsNavButton = 'button', className, ...props }, ref) => (
    <AsNavButton className={classNames(css.NavLink, className)} {...props} ref={ref} />
  ),
);
