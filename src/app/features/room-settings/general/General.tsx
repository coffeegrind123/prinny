import { Box, Text } from 'folds';
import { usePowerLevels } from '../../../hooks/usePowerLevels';
import { useRoom } from '../../../hooks/useRoom';
import {
  RoomProfile,
  RoomEncryption,
  RoomHistoryVisibility,
  RoomJoinRules,
  RoomLocalAddresses,
  RoomPublishedAddresses,
  RoomPublish,
} from '../../common-settings/general';
import { SettingsPageLayout } from '../../settings/menu/SettingsPageLayout';
import { useRoomCreators } from '../../../hooks/useRoomCreators';
import { useRoomPermissions } from '../../../hooks/useRoomPermissions';

type PageProps = {
  requestClose: () => void;
};

export function Overview({ requestClose }: PageProps) {
  const room = useRoom();
  const powerLevels = usePowerLevels(room);
  const creators = useRoomCreators(room);
  const permissions = useRoomPermissions(creators, powerLevels);

  return (
    <SettingsPageLayout title="Overview" requestClose={requestClose}>
      <RoomProfile permissions={permissions} />
    </SettingsPageLayout>
  );
}

export function Access({ requestClose }: PageProps) {
  const room = useRoom();
  const powerLevels = usePowerLevels(room);
  const creators = useRoomCreators(room);
  const permissions = useRoomPermissions(creators, powerLevels);

  return (
    <SettingsPageLayout title="Access" requestClose={requestClose}>
      <Box direction="Column" gap="100">
        <Text as="h3" size="L400">
          Joining
        </Text>
        <RoomJoinRules permissions={permissions} />
        <RoomPublish permissions={permissions} />
      </Box>
      <Box direction="Column" gap="100">
        <Text as="h3" size="L400">
          Messages
        </Text>
        <RoomHistoryVisibility permissions={permissions} />
        <RoomEncryption permissions={permissions} />
      </Box>
      <Box direction="Column" gap="100">
        <Text as="h3" size="L400">
          Addresses
        </Text>
        <RoomPublishedAddresses permissions={permissions} />
        <RoomLocalAddresses permissions={permissions} />
      </Box>
    </SettingsPageLayout>
  );
}
