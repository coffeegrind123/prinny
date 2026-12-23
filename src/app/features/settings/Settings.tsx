import { ChangeEvent, useCallback, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  config,
  Icon,
  IconButton,
  Icons,
  IconSrc,
  Input,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Scroll,
  Text,
} from 'folds';
import { MenuItem } from '../../components/menu';
import { FocusTrap } from '../../components/focus-trap';
import { PageNav, PageNavHeader, PageRoot } from '../../components/page';
import { ScreenSize, useScreenSizeContext } from '../../hooks/useScreenSize';
import { useSwipeGesture } from '../../hooks/useSwipeGesture';
import { BackDismissResult, useBackDismiss } from '../../hooks/useBackDismiss';
import { useUserProfile } from '../../hooks/useUserProfile';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { getMxIdLocalPart, mxcUrlToHttp } from '../../utils/matrix';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { UserAvatar } from '../../components/user-avatar';
import { nameInitials } from '../../utils/common';
import { Devices } from './devices';
import { DeveloperTools } from './developer-tools';
import { About } from './about';
import { Keybinds } from './keybinds/Keybinds';
import { UseStateProvider } from '../../components/UseStateProvider';
import { stopPropagation } from '../../utils/keyboard';
import { LogoutDialog } from '../../components/LogoutDialog';
import * as settingsCss from './styles.css';
import { menuIcons } from './menu/icons';
import {
  SETTINGS_MENU,
  SETTINGS_PAGES,
  SettingsPages,
  isHere,
  searchSettings,
} from './menu/catalog';
import { SettingsPage } from './menu/SettingsPage';
import { SettingsPageLayout } from './menu/SettingsPageLayout';
import { useSettingsDevice } from './menu/useSettingsDevice';

const PAGE_ICONS: Record<SettingsPages, IconSrc> = {
  [SettingsPages.Profile]: Icons.User,
  [SettingsPages.Account]: menuIcons.Key,
  [SettingsPages.Devices]: Icons.Monitor,
  [SettingsPages.Privacy]: Icons.Shield,
  [SettingsPages.Notifications]: Icons.Bell,
  [SettingsPages.Appearance]: menuIcons.Palette,
  [SettingsPages.Sidebar]: menuIcons.PanelLeft,
  [SettingsPages.Messages]: Icons.Message,
  [SettingsPages.Composer]: Icons.Pencil,
  [SettingsPages.Media]: Icons.Photo,
  [SettingsPages.EmojisStickers]: Icons.Smile,
  [SettingsPages.VoiceCalls]: Icons.Phone,
  [SettingsPages.Search]: Icons.Search,
  [SettingsPages.Keybinds]: menuIcons.Keyboard,
  [SettingsPages.CustomCss]: menuIcons.Brush,
  [SettingsPages.DesktopApp]: menuIcons.AppWindow,
  [SettingsPages.DeveloperTools]: Icons.Terminal,
  [SettingsPages.About]: Icons.Info,
};

type SettingsProps = {
  initialPage?: SettingsPages;
  requestClose: () => void;
};
export function Settings({ initialPage, requestClose }: SettingsProps) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const userId = mx.getUserId()!;
  const profile = useUserProfile(userId);
  const displayName = profile.displayName ?? getMxIdLocalPart(userId) ?? userId;
  const avatarUrl = profile.avatarUrl
    ? (mxcUrlToHttp(mx, profile.avatarUrl, useAuthentication, 96, 96, 'crop') ?? undefined)
    : undefined;

  const screenSize = useScreenSizeContext();
  const [activePage, setActivePage] = useState<SettingsPages | undefined>(() => {
    if (initialPage) return initialPage;
    return screenSize === ScreenSize.Mobile ? undefined : SettingsPages.Appearance;
  });
  const device = useSettingsDevice();
  const isMobile = screenSize === ScreenSize.Mobile;
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<string>();
  const searching = query.trim() !== '';
  const hits = useMemo(() => searchSettings(query, device), [query, device]);
  // A page this device lacks (a phone-sized window with Keybinds open) falls back to the first.
  const page = SETTINGS_PAGES.find(({ id }) => id === activePage);
  const shownPage = page && !isHere(page, device) ? SETTINGS_PAGES[0] : page;

  const openPage = (id: SettingsPages, setting?: string) => {
    setQuery('');
    setActivePage(id);
    setFound(setting);
  };
  const swipeRef = useRef<HTMLDivElement>(null);

  const handlePageRequestClose = () => {
    if (screenSize === ScreenSize.Mobile) {
      setActivePage(undefined);
      return;
    }
    requestClose();
  };

  // One step "back" out of Settings, whichever gesture asked for it. On a
  // mobile subpage that means returning to the menu list (matching the
  // per-page X behavior); anywhere else it closes the dialog.
  const handleBack = useCallback((): BackDismissResult => {
    if (screenSize === ScreenSize.Mobile && activePage !== undefined) {
      setActivePage(undefined);
      return 'consumed';
    }
    requestClose();
    return 'closed';
  }, [screenSize, activePage, requestClose]);

  // The system Back gesture and Back button. On Android in gesture-nav mode the
  // left-edge swipe below never happens: the system claims those touches for
  // its own back gesture and hands the WebView a history pop instead, so
  // without this the swipe appeared to do nothing while quietly moving the
  // route behind the dialog. See useBackDismiss for the mechanism.
  useBackDismiss(handleBack);

  // Mobile: left-to-right swipe acts as the X button. Still the only thing that
  // works on a device with three-button navigation, where nothing claims the
  // edge and there is no back gesture to intercept.
  const handleSwipeBack = useCallback(() => {
    if (screenSize !== ScreenSize.Mobile) return;
    handleBack();
  }, [screenSize, handleBack]);

  // NOTE: no commitOffset here. The nav swipes (MobileSwipeBack/Open) slide
  // their element fully off-screen on commit and rely on a route change to
  // unmount it. Settings, however, handles subpage→menu navigation *in place*
  // (setActivePage, no unmount), so an off-screen slide would leave this
  // container stuck translated out of view — a softlock. Snapping back to 0
  // (commitOffset 0) lets the content swap underneath while staying on screen;
  // the modal's own close animation covers the menu→close case.
  //
  // Edge-initiated here, unlike the nav swipes, which take a drag starting
  // anywhere on the screen.
  //
  // That works for the room and the room list: they are near enough full-screen
  // reading surfaces, so a horizontal drag across one means nothing else and
  // may as well mean "back". Settings is the opposite — it is dense with
  // controls, and a swipe-from-anywhere makes every horizontal movement over
  // one of them a navigation, which is how you end up leaving the page you were
  // trying to adjust. Requiring the gesture to start at the left edge is both
  // the Android convention and the thing that stops a control from being able
  // to trigger it at all.
  //
  // `edgeWidth` is wider than the 32px default on purpose: in gesture-nav mode
  // Android reserves roughly the outer 24-48dp for its own back gesture and
  // those touches never reach the WebView, so a narrow region here would be
  // mostly swallowed by the system before it could match.
  useSwipeGesture(swipeRef, {
    edge: 'left',
    edgeWidth: 48,
    threshold: 80,
    onSwipe: handleSwipeBack,
    trackElement: swipeRef,
  });

  const results =
    hits.length > 0 ? (
      hits.map(({ title, page: hitPage, section }) => (
        <MenuItem
          key={`${hitPage.id} ${title}`}
          className={settingsCss.SettingsHit}
          variant="Surface"
          radii="400"
          after={<Icon src={Icons.ChevronRight} size="100" />}
          onClick={() => openPage(hitPage.id, title)}
        >
          <Box as="span" grow="Yes" direction="Column" style={{ minWidth: 0 }}>
            <Text as="span" size="T300">
              {title}
            </Text>
            <Text as="span" size="T200" priority="300">
              {section ? `${hitPage.name}, ${section}` : hitPage.name}
            </Text>
          </Box>
        </MenuItem>
      ))
    ) : (
      <Box direction="Column" alignItems="Center" gap="100" style={{ padding: config.space.S700 }}>
        <Text size="H4">No Settings Found</Text>
        <Text size="T300" priority="300" align="Center">
          Nothing matches “{query.trim()}”.
        </Text>
      </Box>
    );

  return (
    <div
      ref={swipeRef}
      style={{
        flex: '1 1 0%',
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        touchAction: 'pan-y',
      }}
    >
      <PageRoot
        nav={
          screenSize === ScreenSize.Mobile && activePage !== undefined ? undefined : (
            <PageNav size="300">
              <PageNavHeader outlined={false}>
                <Box grow="Yes" gap="200">
                  <Avatar size="200" radii="300">
                    <UserAvatar
                      userId={userId}
                      src={avatarUrl}
                      renderFallback={() => <Text size="H6">{nameInitials(displayName)}</Text>}
                    />
                  </Avatar>
                  <Text size="H4" truncate>
                    Settings
                  </Text>
                </Box>
                <Box shrink="No">
                  {screenSize === ScreenSize.Mobile && (
                    <IconButton onClick={requestClose} variant="Background" aria-label="Close">
                      <Icon src={Icons.Cross} />
                    </IconButton>
                  )}
                </Box>
              </PageNavHeader>
              <Box style={{ padding: `0 ${config.space.S200} ${config.space.S200}` }} shrink="No">
                <Input
                  style={{ flexGrow: 1 }}
                  variant="Surface"
                  size="400"
                  radii="400"
                  outlined
                  placeholder="Search settings"
                  aria-label="Search settings"
                  value={query}
                  onChange={(evt: ChangeEvent<HTMLInputElement>) => setQuery(evt.target.value)}
                  before={<Icon src={Icons.Search} size="100" />}
                  after={
                    searching && (
                      <IconButton
                        size="300"
                        radii="300"
                        variant="Surface"
                        fill="None"
                        aria-label="Clear"
                        onClick={() => setQuery('')}
                      >
                        <Icon src={Icons.Cross} size="50" />
                      </IconButton>
                    )
                  }
                />
              </Box>
              <Box grow="Yes" direction="Column">
                <Scroll hideTrack visibility="Hover" variant="Background" size="300">
                  {isMobile && searching ? (
                    <div className={settingsCss.SettingsMenu}>{results}</div>
                  ) : (
                    <nav className={settingsCss.SettingsMenu} aria-label="Settings">
                      {SETTINGS_MENU.map((group) => (
                        <Box key={group.title} direction="Column" gap="100">
                          <Text className={settingsCss.SettingsMenuGroup} as="h3" size="L400">
                            {group.title}
                          </Text>
                          {group.pages
                            .filter((item) => isHere(item, device))
                            .map((item) => {
                              const active = !searching && shownPage?.id === item.id;
                              return (
                                <MenuItem
                                  key={item.id}
                                  className={settingsCss.SettingsMenuItem}
                                  variant="Background"
                                  size="300"
                                  radii="400"
                                  aria-pressed={active}
                                  aria-current={active ? 'page' : undefined}
                                  before={<Icon src={PAGE_ICONS[item.id]} size="100" />}
                                  onClick={() => openPage(item.id)}
                                >
                                  <Box as="span" direction="Column" style={{ minWidth: 0 }}>
                                    <Text as="span" size="T300" truncate>
                                      {item.name}
                                    </Text>
                                    {isMobile && (
                                      <Text as="span" size="T200" priority="300" truncate>
                                        {item.hint}
                                      </Text>
                                    )}
                                  </Box>
                                </MenuItem>
                              );
                            })}
                        </Box>
                      ))}
                    </nav>
                  )}
                </Scroll>
                <Box style={{ padding: config.space.S200 }} shrink="No" direction="Column">
                  <UseStateProvider initial={false}>
                    {(logout, setLogout) => (
                      <>
                        <Button
                          data-logout
                          size="300"
                          variant="Critical"
                          fill="None"
                          radii="Pill"
                          before={<Icon src={Icons.Power} size="100" />}
                          onClick={() => setLogout(true)}
                        >
                          <Text size="B400">Logout</Text>
                        </Button>
                        {logout && (
                          <Overlay open backdrop={<OverlayBackdrop />}>
                            <OverlayCenter>
                              <FocusTrap
                                focusTrapOptions={{
                                  onDeactivate: () => setLogout(false),
                                  clickOutsideDeactivates: true,
                                  escapeDeactivates: stopPropagation,
                                }}
                              >
                                <LogoutDialog handleClose={() => setLogout(false)} />
                              </FocusTrap>
                            </OverlayCenter>
                          </Overlay>
                        )}
                      </>
                    )}
                  </UseStateProvider>
                </Box>
              </Box>
            </PageNav>
          )
        }
      >
        {!isMobile && searching && (
          <SettingsPageLayout title="Search Results" requestClose={requestClose}>
            <Box direction="Column">{results}</Box>
          </SettingsPageLayout>
        )}
        {!(searching && !isMobile) && shownPage && !shownPage.ownPage && (
          <SettingsPage
            // Remounted per page, so each starts at its top with its own scroll position.
            key={shownPage.id}
            page={shownPage}
            found={found}
            onOpenPage={openPage}
            requestClose={handlePageRequestClose}
          />
        )}
        {!(searching && !isMobile) && shownPage?.id === SettingsPages.Devices && (
          <Devices requestClose={handlePageRequestClose} />
        )}
        {!(searching && !isMobile) && shownPage?.id === SettingsPages.Keybinds && (
          <Keybinds requestClose={handlePageRequestClose} />
        )}
        {!(searching && !isMobile) && shownPage?.id === SettingsPages.DeveloperTools && (
          <DeveloperTools requestClose={handlePageRequestClose} />
        )}
        {!(searching && !isMobile) && shownPage?.id === SettingsPages.About && (
          <About requestClose={handlePageRequestClose} />
        )}
      </PageRoot>
    </div>
  );
}
