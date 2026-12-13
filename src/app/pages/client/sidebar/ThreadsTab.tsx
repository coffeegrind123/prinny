import { Icon, Icons } from 'folds';
import {
  SidebarAvatar,
  SidebarItem,
  SidebarItemBadge,
  SidebarItemTooltip,
} from '../../../components/sidebar';
import { UnreadBadge } from '../../../components/unread-badge';
import { useThreadActivity, useThreadActivityMenu } from '../../../features/thread-activity';

/** Threads activity across rooms; see ThreadActivityMenu. */
export function ThreadsTab() {
  const { unread } = useThreadActivity();
  const { open, isOpen, menu } = useThreadActivityMenu();

  return (
    <SidebarItem active={isOpen}>
      <SidebarItemTooltip tooltip="Threads">
        {(triggerRef) => (
          <SidebarAvatar
            as="button"
            ref={triggerRef}
            outlined
            onClick={open}
            aria-label={unread.total > 0 ? `Threads, ${unread.total} unread` : 'Threads'}
          >
            <Icon src={unread.total > 0 ? Icons.ThreadUnread : Icons.Thread} filled={isOpen} />
          </SidebarAvatar>
        )}
      </SidebarItemTooltip>
      {unread.total > 0 && (
        <SidebarItemBadge hasCount>
          <UnreadBadge highlight={unread.highlight > 0} count={unread.total} />
        </SidebarItemBadge>
      )}
      {menu('Right')}
    </SidebarItem>
  );
}
