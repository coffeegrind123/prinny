import { MouseEventHandler, useEffect, useState } from 'react';
import { Box, Button, config, Icon, Icons, PopOut, RectCords, Spinner, Text } from 'folds';
import { Switch } from '../../../components/labelled-control';
import { Menu, MenuItem } from '../../../components/menu';
import { FocusTrap } from '../../../components/focus-trap';
import { SequenceCard } from '../../../components/sequence-card';
import { SettingTile } from '../../../components/setting-tile';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { stopPropagation } from '../../../utils/keyboard';
import { bytesToSize } from '../../../utils/common';
import { getRoomName } from '../../../utils/room';
import { useEventIndex } from '../../../utils/eventIndex/activeIndexer';
import {
  eventIndexSupported,
  IndexStats,
  IndexTokenizer,
  INDEX_TOKENIZERS,
} from '../../../utils/eventIndex/api';
import { SequenceCardStyle } from '../styles.css';

const TOKENIZER_NAMES: Record<IndexTokenizer, string> = {
  words: 'Words',
  stemmed: 'Words, English word forms',
  ngram: 'Any characters (CJK)',
};

const TOKENIZER_HINTS: Record<IndexTokenizer, string> = {
  words: 'Finds words by how they start, in any language that puts spaces between words.',
  stemmed: 'As Words, and "running" also finds "run" and "runs". English only.',
  ngram: 'Finds any run of characters, for Chinese, Japanese, Korean and Thai. A bigger index.',
};

const CRAWL_DELAYS: { ms: number; name: string }[] = [
  { ms: 500, name: 'Fast' },
  { ms: 3000, name: 'Normal' },
  { ms: 10000, name: 'Gentle' },
];

/** How often the counts refresh while the crawler is writing. */
const STATS_REFRESH_MS = 2000;

type SelectProps<T extends string | number> = {
  value: T;
  items: { value: T; name: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
};

function SettingSelect<T extends string | number>({
  value,
  items,
  onChange,
  disabled,
}: SelectProps<T>) {
  const [menuCords, setMenuCords] = useState<RectCords>();

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        disabled={disabled}
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">{items.find((i) => i.value === value)?.name ?? String(value)}</Text>
      </Button>
      <PopOut
        anchor={menuCords}
        offset={5}
        position="Bottom"
        align="End"
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: () => setMenuCords(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) =>
                evt.key === 'ArrowDown' || evt.key === 'ArrowRight',
              isKeyBackward: (evt: KeyboardEvent) =>
                evt.key === 'ArrowUp' || evt.key === 'ArrowLeft',
              escapeDeactivates: stopPropagation,
            }}
          >
            <Menu>
              <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
                {items.map((item) => (
                  <MenuItem
                    key={item.value}
                    size="300"
                    variant={value === item.value ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => {
                      onChange(item.value);
                      setMenuCords(undefined);
                    }}
                  >
                    <Text size="T300">{item.name}</Text>
                  </MenuItem>
                ))}
              </Box>
            </Menu>
          </FocusTrap>
        }
      />
    </>
  );
}

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

function IndexStatus() {
  const mx = useMatrixClient();
  const { indexer, status } = useEventIndex();
  const [stats, setStats] = useState<IndexStats>();
  const [retrying, setRetrying] = useState(false);

  // Counts follow the index as the crawler writes, at most every 2 s.
  useEffect(() => {
    if (!indexer || status.state !== 'ready') return undefined;
    let live = true;
    const timer = setTimeout(
      () => {
        indexer.backend
          .stats()
          .then((s) => {
            if (live) setStats(s);
          })
          .catch(() => undefined);
      },
      stats ? STATS_REFRESH_MS : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `stats` is left out on purpose: it only picks the first delay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexer, status.state, status.revision]);

  const retry = () => {
    if (!indexer) return;
    setRetrying(true);
    indexer
      .open()
      .catch(() => undefined)
      .finally(() => setRetrying(false));
  };

  if (status.state === 'opening' || (status.state === 'closed' && indexer)) {
    return (
      <SettingTile
        title="Opening the index…"
        // A locked keyring answers with an unlock prompt, and the index waits for it.
        description="If your system asks you to unlock its keyring, the index opens once you do."
        after={<Spinner size="200" variant="Secondary" />}
      />
    );
  }

  if (status.state === 'error') {
    const keyring = status.error?.code === 'keyringUnavailable';
    return (
      <SettingTile
        title="The search index could not be opened"
        description={
          keyring
            ? 'No system keyring was found, so the index key cannot be kept safely and no index is made. On Linux this needs a Secret Service, such as GNOME Keyring or KWallet, running and unlocked.'
            : status.error?.message
        }
        after={
          <Button
            size="300"
            variant="Secondary"
            fill="Soft"
            radii="300"
            outlined
            disabled={retrying}
            onClick={retry}
          >
            <Text size="B300">Try Again</Text>
          </Button>
        }
      />
    );
  }

  if (status.state !== 'ready') return null;

  const crawling = status.crawlingRoomId ? mx.getRoom(status.crawlingRoomId) : null;
  const pending = status.pendingRoomIds.length;
  let progress = 'Up to date with every encrypted room.';
  if (pending > 0) {
    const where = crawling ? `Reading ${getRoomName(crawling)}. ` : '';
    progress = `${where}${plural(pending, 'room', 'rooms')} still to read back to the start.`;
  }

  return (
    <SettingTile
      title={
        stats
          ? `${plural(stats.eventCount, 'message', 'messages')} from ${plural(stats.roomCount, 'room', 'rooms')}, ${bytesToSize(stats.size)}`
          : 'Counting…'
      }
      description={progress}
    />
  );
}

/**
 * Settings › General › Message Search: the desktop search index for encrypted
 * rooms (`utils/eventIndex/`). Shown only in the desktop shell.
 */
export function MessageSearchSettings() {
  const { indexer } = useEventIndex();
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useSetting(settingsAtom, 'encryptedSearchIndex');
  const [tokenizer, setTokenizer] = useSetting(settingsAtom, 'eventIndexTokenizer');
  const [crawlDelay, setCrawlDelay] = useSetting(settingsAtom, 'eventIndexCrawlDelay');
  const [turningOff, setTurningOff] = useState(false);

  useEffect(() => {
    let live = true;
    eventIndexSupported()
      .then((value) => {
        if (live) setSupported(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!supported) return null;

  // Off means gone: the index and its key are deleted, as in Element.
  const handleToggle = (value: boolean) => {
    if (value) {
      setEnabled(true);
      return;
    }
    setTurningOff(true);
    (indexer ? indexer.destroy() : Promise.resolve())
      .catch((e) => console.warn('[event-index] could not delete the index', e))
      .finally(() => {
        setEnabled(false);
        setTurningOff(false);
      });
  };

  return (
    <Box direction="Column" gap="100">
      <Text size="L400">Message Search</Text>
      <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
        <SettingTile
          title="Search Index for Encrypted Rooms"
          description="Your homeserver cannot search encrypted rooms. This keeps an index of them on this device, encrypted with a key held in the system keyring, so search finds old messages at once. It reads each room's history in the background. Turning it off deletes the index."
          after={
            turningOff ? (
              <Spinner size="200" variant="Secondary" />
            ) : (
              <Switch variant="Primary" value={enabled} onChange={handleToggle} />
            )
          }
        />
      </SequenceCard>
      {enabled && (
        <>
          <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
            <IndexStatus />
          </SequenceCard>
          <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
            <SettingTile
              title="Match Text By"
              description={`${TOKENIZER_HINTS[tokenizer]} Changing this rebuilds the index from what it holds; nothing is downloaded again.`}
              after={
                <SettingSelect
                  value={tokenizer}
                  items={INDEX_TOKENIZERS.map((t) => ({ value: t, name: TOKENIZER_NAMES[t] }))}
                  onChange={setTokenizer}
                />
              }
            />
          </SequenceCard>
          <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
            <SettingTile
              title="Reading Speed"
              description="How quickly the index reads room history from your homeserver: one request of 100 messages every half second, 3 seconds or 10 seconds."
              after={
                <SettingSelect
                  value={crawlDelay}
                  items={CRAWL_DELAYS.map((d) => ({ value: d.ms, name: d.name }))}
                  onChange={setCrawlDelay}
                />
              }
            />
          </SequenceCard>
        </>
      )}
    </Box>
  );
}
