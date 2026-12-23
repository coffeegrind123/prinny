import { useCallback, useState } from 'react';
import { Icon, Icons, Text } from 'folds';
import { MenuItem } from '../menu';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useReportSupport } from '../../hooks/useReportSupport';
import { reportRoom } from '../../utils/report';
import { leaveRoomExplicitly } from '../../state/leftRooms';
import { getMxIdServer } from '../../utils/matrix';
import { ReportPrompt } from './ReportPrompt';

type ReportRoomMenuItemProps = {
  roomId: string;
  requestClose: () => void;
};

/** "Report Room" for a room menu; renders nothing when the homeserver can't take room reports. */
export function ReportRoomMenuItem({ roomId, requestClose }: ReportRoomMenuItemProps) {
  const mx = useMatrixClient();
  const api = useReportSupport().room;
  const [open, setOpen] = useState(false);

  const handleReport = useCallback(
    async (reason: string, leave: boolean) => {
      if (!api) {
        return;
      }

      await reportRoom(mx, api, roomId, reason);
      if (leave) {
        await leaveRoomExplicitly(mx, roomId);
      }
    },
    [mx, api, roomId],
  );

  if (!api) {
    return null;
  }

  const close = () => {
    setOpen(false);
    requestClose();
  };

  return (
    <>
      <MenuItem
        onClick={() => setOpen(true)}
        variant="Critical"
        fill="None"
        size="300"
        after={<Icon size="100" src={Icons.Warning} />}
        radii="300"
        aria-pressed={open}
      >
        <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
          Report Room
        </Text>
      </MenuItem>
      {open && (
        <ReportPrompt
          title="Report Room"
          description={`Your report goes to the admins of your server, ${
            getMxIdServer(mx.getSafeUserId()) ?? 'your homeserver'
          }, not to the room's moderators.`}
          followUpLabel="Also leave the room"
          onReport={handleReport}
          onDone={close}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}
