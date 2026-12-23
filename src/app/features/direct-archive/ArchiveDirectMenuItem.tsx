import { useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { Icon, Spinner, Text } from 'folds';
import { MenuItem } from '../../components/menu';
import { AsyncStatus } from '../../hooks/useAsyncCallback';
import { mDirectAtom } from '../../state/mDirectList';
import { useDirectArchiveToggle } from './useDirectArchive';
import { ArchiveIcon, UnarchiveIcon } from './icons';

type ArchiveDirectMenuItemProps = {
  roomId: string;
  requestClose: () => void;
};

/**
 * Archives the DM, or unarchives it; the menu closes once the server has the change. Renders
 * nothing for a room m.direct does not list.
 */
export function ArchiveDirectMenuItem({ roomId, requestClose }: ArchiveDirectMenuItemProps) {
  const direct = useAtomValue(mDirectAtom).has(roomId);
  const { archived, state, toggle } = useDirectArchiveToggle(roomId);
  const changing = state.status === AsyncStatus.Loading;
  const failed = state.status === AsyncStatus.Error;

  useEffect(() => {
    if (state.status === AsyncStatus.Success) {
      requestClose();
    }
  }, [state.status, requestClose]);

  if (!direct) {
    return null;
  }

  let label = archived ? 'Unarchive' : 'Archive';
  if (failed) {
    label = archived ? 'Unarchive failed, retry' : 'Archive failed, retry';
  }

  return (
    <MenuItem
      onClick={toggle}
      variant={failed ? 'Critical' : undefined}
      fill={failed ? 'None' : undefined}
      size="300"
      after={
        changing ? (
          <Spinner size="100" variant="Secondary" />
        ) : (
          <Icon size="100" src={archived ? UnarchiveIcon : ArchiveIcon} />
        )
      }
      radii="300"
      disabled={changing}
    >
      <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
        {label}
      </Text>
    </MenuItem>
  );
}
