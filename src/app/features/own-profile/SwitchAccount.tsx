import { useState } from 'react';
import { Avatar, Box, color, config, Icon, Icons, Line, Spinner, Text } from 'folds';
import { MenuItem } from '../../components/menu';
import { UserAvatar } from '../../components/user-avatar';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { getAccounts } from '../../state/accounts';
import { getMxIdLocalPart } from '../../utils/matrix';
import { nameInitials } from '../../utils/common';
import { addAccount, signInAgain, switchAccount } from '../../../client/accountSwitch';
import * as css from './styles.css';

/** The other accounts on this device. Opening one reloads the app as that account. */
export function SwitchAccount() {
  const mx = useMatrixClient();
  const userId = mx.getSafeUserId();
  const [accounts] = useState(() => getAccounts().filter((account) => account.userId !== userId));
  const [opening, setOpening] = useState<string>();
  const [failed, setFailed] = useState(false);

  const open = async (work: () => Promise<boolean | void>, id: string) => {
    setOpening(id);
    setFailed(false);
    const opened = await work().catch(() => false);
    if (opened !== false) return;
    setOpening(undefined);
    setFailed(true);
  };

  return (
    <>
      <Line size="300" variant="Surface" style={{ margin: `${config.space.S100} 0` }} />
      <Text as="h2" size="L400" priority="300" className={css.SectionTitle}>
        Switch Account
      </Text>
      {accounts.map(({ userId: id, signedOut, profile }) => {
        const name = profile.displayName ?? getMxIdLocalPart(id) ?? id;
        return (
          <MenuItem
            key={id}
            className={css.AccountRow}
            radii="300"
            disabled={opening !== undefined}
            aria-busy={opening === id}
            before={
              <Avatar size="200" radii="300">
                <UserAvatar
                  userId={id}
                  src={profile.avatar}
                  alt=""
                  renderFallback={() => <Text size="H6">{nameInitials(name)}</Text>}
                />
              </Avatar>
            }
            after={opening === id && <Spinner size="100" variant="Secondary" />}
            onClick={() => open(() => (signedOut ? signInAgain(id) : switchAccount(id, mx)), id)}
          >
            <Box grow="Yes" direction="Column" style={{ minWidth: 0 }}>
              <Text as="span" size="T300" truncate>
                {name}
              </Text>
              <Text as="span" size="T200" priority="300" truncate>
                {signedOut ? 'Signed out. Select to sign in again.' : id}
              </Text>
            </Box>
          </MenuItem>
        );
      })}
      {failed && (
        <Text
          role="alert"
          size="T200"
          className={css.SectionTitle}
          style={{ color: color.Critical.Main }}
        >
          Could not switch account. Try again.
        </Text>
      )}
      <MenuItem
        size="300"
        radii="300"
        disabled={opening !== undefined}
        before={<Icon size="100" src={Icons.Plus} />}
        onClick={() => open(addAccount, '')}
      >
        <Text size="B400">Add Account</Text>
      </MenuItem>
    </>
  );
}
