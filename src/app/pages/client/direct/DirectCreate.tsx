import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Box, Icon, IconButton, Icons, Scroll } from 'folds';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { getDirectCreateSearchParams } from '../../pathSearchParam';
import { getDirectRoomPath } from '../../pathUtils';
import { getDMRoomFor } from '../../../utils/matrix';
import { useDirectRooms } from './useDirectRooms';
import { useRoomNavigate } from '../../../hooks/useRoomNavigate';
import { ScreenSize, useScreenSizeContext } from '../../../hooks/useScreenSize';
import {
  Page,
  PageContent,
  PageContentCenter,
  PageHeader,
  PageHeaderTitle,
  PageHero,
  PageHeroSection,
} from '../../../components/page';
import { BackRouteHandler } from '../../../components/BackRouteHandler';
import { CreateChat } from '../../../features/create-chat';

export function DirectCreate() {
  const mx = useMatrixClient();
  const screenSize = useScreenSizeContext();

  const navigate = useNavigate();
  const { navigateRoom } = useRoomNavigate();
  const [searchParams] = useSearchParams();
  const { userId } = getDirectCreateSearchParams(searchParams);

  const directs = useDirectRooms();
  const [encryption, setEncryption] = useState(true);

  useEffect(() => {
    if (userId) {
      const roomId = getDMRoomFor(mx, userId)?.roomId;
      if (!roomId) return;
      // An untagged room the fallback found is still the DM; it just does not
      // live under Direct.
      if (directs.includes(roomId)) {
        navigate(getDirectRoomPath(roomId), { replace: true });
      } else {
        navigateRoom(roomId, undefined, { replace: true });
      }
    }
  }, [mx, navigate, navigateRoom, directs, userId]);

  return (
    <Page>
      {screenSize === ScreenSize.Mobile && (
        <PageHeader balance outlined={false}>
          <Box grow="Yes" alignItems="Center" gap="200">
            <BackRouteHandler>
              {(onBack) => (
                <IconButton fill="None" onClick={onBack} aria-label="Back">
                  <Icon src={Icons.ArrowLeft} />
                </IconButton>
              )}
            </BackRouteHandler>
            <PageHeaderTitle>Create Chat</PageHeaderTitle>
          </Box>
        </PageHeader>
      )}
      <Box grow="Yes">
        <Scroll hideTrack visibility="Hover">
          <PageContent>
            <PageContentCenter>
              <PageHeroSection>
                <Box direction="Column" gap="700">
                  <PageHero
                    // On phones the header above names the page.
                    titleAs={screenSize === ScreenSize.Mobile ? 'h2' : 'h1'}
                    icon={<Icon size="600" src={Icons.Mention} />}
                    title="Create Chat"
                    subTitle={
                      encryption
                        ? 'Start a private, encrypted chat by entering a user ID.'
                        : 'Start a private chat by entering a user ID.'
                    }
                  />
                  <CreateChat
                    defaultUserId={userId}
                    encryption={encryption}
                    onEncryptionChange={setEncryption}
                  />
                </Box>
              </PageHeroSection>
            </PageContentCenter>
          </PageContent>
        </Scroll>
      </Box>
    </Page>
  );
}
