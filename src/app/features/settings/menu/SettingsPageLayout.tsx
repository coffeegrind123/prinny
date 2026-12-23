import { ReactNode, RefObject } from 'react';
import { Box, Icon, IconButton, Icons, Scroll, Text } from 'folds';
import { Page, PageContent, PageContentCenter, PageHeader } from '../../../components/page';
import { ScreenSize, useScreenSizeContext } from '../../../hooks/useScreenSize';

type SettingsPageLayoutProps = {
  title: string;
  requestClose: () => void;
  scrollRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
};

/** A settings page: its name, a way out, and a scrolling column of sections. */
export function SettingsPageLayout({
  title,
  requestClose,
  scrollRef,
  children,
}: SettingsPageLayoutProps) {
  const isMobile = useScreenSizeContext() === ScreenSize.Mobile;

  return (
    <Page>
      <PageHeader outlined={false} balance={isMobile}>
        <Box grow="Yes" gap="200" alignItems="Center">
          {/* On a phone this leads back to the menu, so it is drawn as Back. */}
          {isMobile && (
            <IconButton onClick={requestClose} variant="Surface" fill="None" aria-label="Back">
              <Icon src={Icons.ArrowLeft} />
            </IconButton>
          )}
          <Box grow="Yes" alignItems="Center">
            <Text as="h2" size="H3" truncate>
              {title}
            </Text>
          </Box>
          {!isMobile && (
            <Box shrink="No">
              <IconButton onClick={requestClose} variant="Surface" fill="None" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Box>
          )}
        </Box>
      </PageHeader>
      <Box grow="Yes">
        <Scroll ref={scrollRef} hideTrack visibility="Hover">
          <PageContent>
            <PageContentCenter>
              <Box direction="Column" gap="700">
                {children}
              </Box>
            </PageContentCenter>
          </PageContent>
        </Scroll>
      </Box>
    </Page>
  );
}
