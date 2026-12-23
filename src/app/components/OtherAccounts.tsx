import { useState } from 'react';
import { Button, Text } from 'folds';
import { MatrixClient } from 'matrix-js-sdk';
import { getOtherAccounts } from '../state/accounts';
import { switchAccount } from '../../client/accountSwitch';

/** Buttons to the other accounts, for a screen shown because this one cannot start. */
export function OtherAccounts({ mx }: { mx?: MatrixClient }) {
  const [opening, setOpening] = useState(false);
  const [accounts] = useState(getOtherAccounts);

  return accounts.map(({ userId }) => (
    <Button
      key={userId}
      type="button"
      variant="Secondary"
      fill="Soft"
      disabled={opening}
      onClick={async () => {
        setOpening(true);
        if (!(await switchAccount(userId, mx))) setOpening(false);
      }}
    >
      <Text as="span" size="B400" truncate>
        Switch to {userId}
      </Text>
    </Button>
  ));
}
