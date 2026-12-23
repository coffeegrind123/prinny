import classNames from 'classnames';
import { as, Avatar, Text, Tooltip, TooltipProvider, toRem } from 'folds';
import {
  ComponentProps,
  createContext,
  ReactNode,
  RefCallback,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';
import * as css from './Sidebar.css';

const ActiveContext = createContext(false);

export const SidebarItem = as<'div', css.SidebarItemVariants & { unreadPill?: boolean }>(
  ({ as: AsSidebarAvatarBox = 'div', className, active, unreadPill, children, ...props }, ref) => (
    <AsSidebarAvatarBox
      className={classNames(css.SidebarItem({ active }), className)}
      {...props}
      ref={ref}
    >
      {unreadPill && !active && <span className={css.SidebarItemUnreadPill} aria-hidden />}
      <ActiveContext.Provider value={!!active}>{children}</ActiveContext.Provider>
    </AsSidebarAvatarBox>
  ),
);

export const SidebarItemBadge = as<'div', css.SidebarItemBadgeVariants>(
  ({ as: AsSidebarBadgeBox = 'div', className, hasCount, placement, ...props }, ref) => (
    <AsSidebarBadgeBox
      className={classNames(css.SidebarItemBadge({ hasCount, placement }), className)}
      {...props}
      ref={ref}
    />
  ),
);

export function SidebarItemTooltip({
  tooltip,
  children,
}: {
  tooltip?: ReactNode | string;
  children: (triggerRef: RefCallback<HTMLElement | SVGElement>) => ReactNode;
}) {
  // The rail's buttons hold a picture or an icon, and the tooltip that names them exists only
  // while hovered, so nothing else names them. Set again whenever the text changes.
  const named = useRef<HTMLElement | SVGElement | null>(null);
  useLayoutEffect(() => {
    if (named.current && typeof tooltip === 'string') {
      named.current.setAttribute('aria-label', tooltip);
    }
  }, [tooltip]);

  if (!tooltip) {
    return children(() => undefined);
  }

  return (
    <TooltipProvider
      delay={400}
      position="Right"
      tooltip={
        <Tooltip style={{ maxWidth: toRem(280) }}>
          <Text size="H5">{tooltip}</Text>
        </Tooltip>
      }
    >
      {(triggerRef) =>
        children((node) => {
          triggerRef(node);
          if (!node) {
            named.current = null;
          } else if (typeof tooltip === 'string' && !node.hasAttribute('aria-label')) {
            node.setAttribute('aria-label', tooltip);
            named.current = node;
          }
        })
      }
    </TooltipProvider>
  );
}

export const SidebarAvatar = as<'div', css.SidebarAvatarVariants & ComponentProps<typeof Avatar>>(
  ({ className, size, outlined, radii, ...props }, ref) => (
    <Avatar
      aria-current={useContext(ActiveContext) || undefined}
      className={classNames(css.SidebarAvatar({ size, outlined }), className)}
      radii={radii}
      {...props}
      ref={ref}
    />
  ),
);

export const SidebarFolder = as<'div', css.SidebarFolderVariants>(
  ({ as: AsSidebarFolder = 'div', className, state, ...props }, ref) => (
    <AsSidebarFolder
      className={classNames(css.SidebarFolder({ state }), className)}
      {...props}
      ref={ref}
    />
  ),
);

export const SidebarFolderDropTarget = as<'div', css.SidebarFolderDropTargetVariants>(
  ({ as: AsSidebarFolderDropTarget = 'div', className, position, ...props }, ref) => (
    <AsSidebarFolderDropTarget
      className={classNames(css.SidebarFolderDropTarget({ position }), className)}
      {...props}
      ref={ref}
    />
  ),
);
