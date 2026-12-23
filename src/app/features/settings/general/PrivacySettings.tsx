import { useCallback, useEffect, useState } from 'react';
import { Box, Button, Spinner, Text, color } from 'folds';
import { Switch } from '../../../components/labelled-control';
import { SequenceCard } from '../../../components/sequence-card';
import { SequenceCardStyle } from '../styles.css';
import { SettingTile } from '../../../components/setting-tile';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { useAccountDataCallback } from '../../../hooks/useAccountDataCallback';
import {
  INVITE_CONFIG_MSC4155,
  INVITE_CONFIG_STABLE,
  INVITE_CONFIG_UNSTABLE,
  blocksAllInvites,
  inviteBlockingWrites,
} from '../../../utils/inviteBlocking';
import {
  MediaPreviewValue,
  InviteAvatarsValue,
  mediaPreviewWrites,
  resolveMediaPreviewConfig,
} from '../../../utils/mediaPreview';
import { useGlobalMediaPreviewLevel } from '../../../hooks/useMediaPreview';

// Invites the server rejects on your behalf: MSC4380 (merged) plus the older
// MSC4155 form, see utils/inviteBlocking.ts. Only "block everything" is
// offered; MSC4155's per-user and per-server lists need a management UI of
// their own, and entries made in another client are kept untouched.
const INVITE_CONFIG_TYPES = [INVITE_CONFIG_STABLE, INVITE_CONFIG_UNSTABLE, INVITE_CONFIG_MSC4155];

// MSC4278 media previews: written as m.media_preview_config and the unstable
// io.element.msc4278 copy, read stable first (utils/mediaPreview.ts). Enforced
// by hooks/useMediaPreview.ts in every renderer that loads room media.

/** Invites and media previews are account data, shared with your other apps. */
const useAccountPrivacy = () => {
  const mx = useMatrixClient();

  const [blockInvites, setBlockInvites] = useState(false);
  const mediaLevel = useGlobalMediaPreviewLevel();
  const { media_previews: mediaPreviews, invite_avatars: inviteAvatars } =
    resolveMediaPreviewConfig(mediaLevel);

  // Read once on mount, then again whenever the server pushes a change — these
  // settings follow the account, so another client changing them must not leave
  // this one showing something else.
  const readSettings = useCallback(() => {
    setBlockInvites(
      blocksAllInvites(
        Object.fromEntries(
          INVITE_CONFIG_TYPES.map((type) => [type, mx.getAccountData(type as never)?.getContent()]),
        ),
      ),
    );
  }, [mx]);

  useEffect(() => {
    readSettings();
  }, [readSettings]);

  useAccountDataCallback(
    mx,
    useCallback(
      (event) => {
        const type = event.getType();
        if (INVITE_CONFIG_TYPES.includes(type)) readSettings();
      },
      [readSettings],
    ),
  );

  const [saveState, save] = useAsyncCallback<void, Error, [Record<string, object>]>(
    useCallback(
      async (writes) => {
        // Stable first: a server that knows it decides by it.
        for (const [type, content] of Object.entries(writes)) {
          await mx.setAccountData(type as never, content as never);
        }
        readSettings();
      },
      [mx, readSettings],
    ),
  );

  const saving = saveState.status === AsyncStatus.Loading;

  // Keys the account has never set stay unset, so a server-side default (the
  // MSC lets homeservers seed one) keeps applying to them.
  const setMedia = (
    next: Partial<{ media_previews: MediaPreviewValue; invite_avatars: InviteAvatarsValue }>,
  ) => save(mediaPreviewWrites({ ...mediaLevel, ...next }));

  const setBlockAll = (value: boolean) =>
    save(
      inviteBlockingWrites(value, mx.getAccountData(INVITE_CONFIG_MSC4155 as never)?.getContent()),
    );

  return { blockInvites, setBlockAll, mediaPreviews, inviteAvatars, setMedia, saveState, saving };
};

function SaveState({ failed, saving }: { failed: boolean; saving: boolean }) {
  return (
    <>
      {failed && (
        <Text size="T200" style={{ color: color.Critical.Main }}>
          Could not save. Your server may not support this setting yet.
        </Text>
      )}
      {saving && <Spinner size="100" variant="Secondary" />}
    </>
  );
}

export function InvitePrivacy() {
  const { blockInvites, setBlockAll, inviteAvatars, setMedia, saveState, saving } =
    useAccountPrivacy();

  return (
    <>
      <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
        <SettingTile
          title="Block All Incoming Invites"
          description="Your server rejects every room invite before it reaches you, including from people you already share a room with. Requires server support (MSC4380, or the older MSC4155)."
          after={
            <Switch
              variant="Primary"
              value={blockInvites}
              disabled={saving}
              onChange={setBlockAll}
            />
          }
        />
      </SequenceCard>
      <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
        <SettingTile
          title="Show Avatars in Invites"
          description="Turn off so a room you have been invited to by a stranger cannot make your client fetch its picture."
          after={
            <Switch
              variant="Primary"
              value={inviteAvatars === 'on'}
              disabled={saving}
              onChange={(value) => setMedia({ invite_avatars: value ? 'on' : 'off' })}
            />
          }
        />
      </SequenceCard>
      <SaveState failed={saveState.status === AsyncStatus.Error} saving={saving} />
    </>
  );
}

export function MediaPreviewPrivacy() {
  const { mediaPreviews, setMedia, saveState, saving } = useAccountPrivacy();

  return (
    <>
      <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
        <SettingTile
          title="Show Media Previews"
          description="Loading a preview fetches it from the sender's server, which tells that server you have opened the message."
        >
          <Box gap="100" style={{ marginTop: '8px' }}>
            {(['on', 'private', 'off'] as MediaPreviewValue[]).map((value) => (
              <Button
                key={value}
                size="300"
                variant={mediaPreviews === value ? 'Primary' : 'Secondary'}
                fill={mediaPreviews === value ? 'Solid' : 'None'}
                radii="Pill"
                disabled={saving}
                onClick={() => setMedia({ media_previews: value })}
              >
                <Text size="T300">
                  {value === 'on' && 'Always'}
                  {value === 'private' && 'Private rooms only'}
                  {value === 'off' && 'Never'}
                </Text>
              </Button>
            ))}
          </Box>
        </SettingTile>
      </SequenceCard>
      <SaveState failed={saveState.status === AsyncStatus.Error} saving={saving} />
    </>
  );
}
