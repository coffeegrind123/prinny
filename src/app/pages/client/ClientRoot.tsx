import {
  Box,
  Button,
  config,
  Dialog,
  Icon,
  IconButton,
  Icons,
  PopOut,
  RectCords,
  Spinner,
  Text,
  toRem,
} from 'folds';
import { Menu, MenuItem } from '../../components/menu';
import { HttpApiEvent, HttpApiEventHandlerMap, MatrixClient } from 'matrix-js-sdk';
import { FocusTrap } from '../../components/focus-trap';
import { MouseEventHandler, ReactNode, useCallback, useEffect, useState } from 'react';
import {
  CLEAR_CACHE_BLOCKED_MESSAGE,
  clearCacheAndReload,
  clearClientStores,
  clearLoginData,
  endSession,
  initClient,
  logoutClient,
  startClient,
} from '../../../client/initMatrix';
import { adoptRenewedTokens } from '../../../client/oauthTokens';
import { getRenewedTokens } from '../../utils/mobile-push';
import { logoutReason, rememberLogoutReason } from '../../../client/sessionEnd';
import { OtherAccounts } from '../../components/OtherAccounts';
import { SplashScreen } from '../../components/splash-screen';
import { ServerConfigsLoader } from '../../components/ServerConfigsLoader';
import { CapabilitiesProvider } from '../../hooks/useCapabilities';
import { MediaConfigProvider } from '../../hooks/useMediaConfig';
import { MatrixClientProvider } from '../../hooks/useMatrixClient';
import { SpecVersions } from './SpecVersions';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { useSyncState } from '../../hooks/useSyncState';
import { useSyncRecovery } from '../../hooks/useSyncRecovery';
import { stopPropagation } from '../../utils/keyboard';
import { StorageStatus } from './StorageStatus';
import { DeviceKeysStatus } from './DeviceKeysStatus';
import { SyncStatus } from './SyncStatus';
import { AuthMetadataProvider } from '../../hooks/useAuthMetadata';
import { ServerSoftwareProvider } from '../../hooks/useServerSoftware';
import { getActiveSession } from '../../state/sessions';
import { getOtherAccounts } from '../../state/accounts';
import { switchAccount } from '../../../client/accountSwitch';
import { AutoDiscovery } from './AutoDiscovery';
import { useUnifiedPush } from '../../hooks/useUnifiedPush';
import { useWebPush } from '../../hooks/useWebPush';
import { SoftLogout } from './SoftLogout';
import { errorMessage } from '../../utils/errorMessage';

function ClientRootLoading() {
  return (
    <SplashScreen>
      <Box direction="Column" grow="Yes" alignItems="Center" justifyContent="Center" gap="400">
        <Spinner variant="Secondary" size="600" />
        <Text>Heating up</Text>
      </Box>
    </SplashScreen>
  );
}

function ClientRootOptions({ mx }: { mx?: MatrixClient }) {
  const [menuAnchor, setMenuAnchor] = useState<RectCords>();
  const [clearCacheBlocked, setClearCacheBlocked] = useState(false);
  const [accounts] = useState(getOtherAccounts);

  const handleToggle: MouseEventHandler<HTMLButtonElement> = (evt) => {
    const cords = evt.currentTarget.getBoundingClientRect();
    setMenuAnchor((currentState) => {
      if (currentState) return undefined;
      return cords;
    });
  };

  return (
    <IconButton
      style={{
        position: 'absolute',
        top: config.space.S100,
        right: config.space.S100,
      }}
      variant="Background"
      fill="None"
      onClick={handleToggle}
      aria-haspopup="menu"
      aria-expanded={!!menuAnchor}
      aria-label="More Options"
    >
      <Icon size="200" src={Icons.VerticalDots} />
      <PopOut
        anchor={menuAnchor}
        position="Bottom"
        align="End"
        offset={6}
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              returnFocusOnDeactivate: false,
              onDeactivate: () => setMenuAnchor(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
              isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
              escapeDeactivates: stopPropagation,
            }}
          >
            <Menu>
              <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
                {mx && (
                  <MenuItem
                    onClick={() => clearCacheAndReload(mx, () => setClearCacheBlocked(true))}
                    size="300"
                    radii="300"
                  >
                    <Text as="span" size="T300" truncate>
                      Clear Cache and Reload
                    </Text>
                  </MenuItem>
                )}
                {clearCacheBlocked && (
                  <Text
                    size="T200"
                    style={{ maxWidth: toRem(240), padding: `0 ${config.space.S200}` }}
                  >
                    {CLEAR_CACHE_BLOCKED_MESSAGE}
                  </Text>
                )}
                {accounts.map(({ userId }) => (
                  <MenuItem
                    key={userId}
                    onClick={() => switchAccount(userId, mx)}
                    size="300"
                    radii="300"
                  >
                    <Text as="span" size="T300" truncate>
                      Switch to {userId}
                    </Text>
                  </MenuItem>
                ))}
                <MenuItem
                  onClick={() => {
                    if (mx) {
                      logoutClient(mx);
                      return;
                    }
                    clearLoginData();
                  }}
                  size="300"
                  radii="300"
                  variant="Critical"
                  fill="None"
                >
                  <Text as="span" size="T300" truncate>
                    Logout
                  </Text>
                </MenuItem>
              </Box>
            </Menu>
          </FocusTrap>
        }
      />
    </IconButton>
  );
}

/**
 * The SDK raises SessionLoggedOut for every M_UNKNOWN_TOKEN, soft logouts included. Only a hard
 * logout means the device is gone; on a soft one (`soft_logout: true`, e.g. an expired session
 * lifetime) the device and its keys are still valid, so keep the stores and ask the user to sign
 * in again instead of wiping every room key that isn't in backup.
 */
const useLogoutListener = (mx?: MatrixClient): boolean => {
  const [softLoggedOut, setSoftLoggedOut] = useState(false);

  useEffect(() => {
    let handled = false;
    const handleLogout: HttpApiEventHandlerMap[HttpApiEvent.SessionLoggedOut] = async (error) => {
      // Every in-flight request that hits the dead token emits this again.
      if (handled) return;
      handled = true;
      mx?.stopClient();

      if (error.data?.soft_logout === true) {
        setSoftLoggedOut(true);
        return;
      }

      // Shown on the login page after the reload, so a hard logout is not a silent one.
      rememberLogoutReason(logoutReason(error));
      if (!mx) return;
      await clearClientStores(mx);
      await endSession(mx.getSafeUserId(), { endedByServer: true });
    };

    mx?.on(HttpApiEvent.SessionLoggedOut, handleLogout);
    return () => {
      mx?.removeListener(HttpApiEvent.SessionLoggedOut, handleLogout);
    };
  }, [mx]);

  return softLoggedOut;
};

type ClientRootProps = {
  children: ReactNode;
};
export function ClientRoot({ children }: ClientRootProps) {
  const [loading, setLoading] = useState(true);
  const { baseUrl, userId } = getActiveSession() ?? {};

  const [loadState, loadMatrix] = useAsyncCallback<MatrixClient, Error, []>(
    useCallback(async () => {
      const stored = getActiveSession();
      if (stored?.refreshToken) await adoptRenewedTokens(stored.userId, await getRenewedTokens());
      const session = getActiveSession();
      if (!session) {
        throw new Error('No session Found!');
      }
      return initClient(session);
    }, []),
  );
  const mx = loadState.status === AsyncStatus.Success ? loadState.data : undefined;
  const [startState, startMatrix] = useAsyncCallback<void, Error, [MatrixClient]>(
    useCallback((m) => startClient(m), []),
  );

  const softLoggedOut = useLogoutListener(mx);

  useEffect(() => {
    if (loadState.status === AsyncStatus.Idle) {
      loadMatrix();
    }
  }, [loadState, loadMatrix]);

  useEffect(() => {
    if (mx && !mx.clientRunning) {
      startMatrix(mx);
    }
  }, [mx, startMatrix]);

  useSyncState(
    mx,
    useCallback((state) => {
      if (state === 'PREPARED') {
        setLoading(false);
      }
    }, []),
  );

  useUnifiedPush(mx);
  useWebPush(mx);
  useSyncRecovery(mx);

  if (mx && softLoggedOut) {
    return <SoftLogout mx={mx} />;
  }

  return (
    <AutoDiscovery userId={userId!} baseUrl={baseUrl!}>
      <SpecVersions baseUrl={baseUrl!}>
        {mx && <SyncStatus mx={mx} />}
        {mx && <StorageStatus />}
        {mx && <DeviceKeysStatus mx={mx} />}
        {loading && <ClientRootOptions mx={mx} />}
        {(loadState.status === AsyncStatus.Error || startState.status === AsyncStatus.Error) && (
          <SplashScreen>
            <Box
              direction="Column"
              grow="Yes"
              alignItems="Center"
              justifyContent="Center"
              gap="400"
            >
              <Dialog>
                <Box direction="Column" gap="400" style={{ padding: config.space.S400 }}>
                  {loadState.status === AsyncStatus.Error && (
                    <Text>{`Failed to load. ${errorMessage(loadState.error)}`}</Text>
                  )}
                  {startState.status === AsyncStatus.Error && (
                    <Text>{`Failed to start. ${errorMessage(startState.error)}`}</Text>
                  )}
                  <Button variant="Critical" onClick={mx ? () => startMatrix(mx) : loadMatrix}>
                    <Text as="span" size="B400">
                      Retry
                    </Text>
                  </Button>
                  <OtherAccounts mx={mx} />
                </Box>
              </Dialog>
            </Box>
          </SplashScreen>
        )}
        {loading || !mx ? (
          <ClientRootLoading />
        ) : (
          <MatrixClientProvider value={mx}>
            <ServerConfigsLoader>
              {(serverConfigs) => (
                <CapabilitiesProvider value={serverConfigs.capabilities ?? {}}>
                  <MediaConfigProvider value={serverConfigs.mediaConfig ?? {}}>
                    <AuthMetadataProvider value={serverConfigs.authMetadata}>
                      <ServerSoftwareProvider value={serverConfigs.serverSoftware}>
                        {children}
                      </ServerSoftwareProvider>
                    </AuthMetadataProvider>
                  </MediaConfigProvider>
                </CapabilitiesProvider>
              )}
            </ServerConfigsLoader>
          </MatrixClientProvider>
        )}
      </SpecVersions>
    </AutoDiscovery>
  );
}
