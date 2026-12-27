import { ChangeEvent, KeyboardEventHandler, useCallback, useMemo, useRef, useState } from 'react';
import { Box, Button, Icon, Icons, Input, Scroll, Spinner, Text } from 'folds';
import classNames from 'classnames';
import { PrimitiveAtom, useSetAtom } from 'jotai';
import * as css from './components/styles.css';
import { EmojiGroupLabelRow, EmojiItemRow, PreviewData } from './components';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { mxcUrlToHttp } from '../../utils/matrix';
import { mobileOrTablet } from '../../utils/user-agent';
import { StoredMashup, rememberMashup, useStoredMashups } from '../../state/emojiMashups';
import { useMashupPinning } from '../../hooks/useMashupImagePack';
import {
  KitchenCombo,
  KitchenEmoji,
  findKitchenEmoji,
  kitchenEmojis,
  kitchenPartners,
  mashupLabel,
  mashupShortcode,
} from '../../plugins/emoji-kitchen';
import { useMashupUpload } from './useMashupUpload';
import { errorMessage } from '../../utils/errorMessage';

const RECENT_GROUP_ID = 'mashup_recent';
const RESULT_GROUP_ID = 'mashup_results';
const CHOICE_GROUP_ID = 'mashup_choices';
/** The rest are in the Mashups group of the Emoji tab. */
const MAX_RECENT = 16;

/** 😀 if Google drew it, otherwise whatever the roster starts with. */
const defaultSubject = (): KitchenEmoji | undefined =>
  findKitchenEmoji('1f600') ?? kitchenEmojis[0];

const matchesQuery = (subject: KitchenEmoji, query: string): boolean => {
  if (!query) return true;
  const needle = query.toLowerCase();
  if (subject.emoji.label.toLowerCase().includes(needle)) return true;
  const shortcodes = Array.isArray(subject.emoji.shortcodes)
    ? subject.emoji.shortcodes
    : [subject.emoji.shortcode];
  return shortcodes.some((shortcode) => shortcode.toLowerCase().includes(needle));
};

type MashupTileProps = {
  src: string;
  label: string;
  busy?: boolean;
  onPick: () => void;
  onHover: () => void;
  pin?: {
    pinned: boolean;
    onToggle: () => void;
  };
};

function MashupTile({ src, label, busy, onPick, onHover, pin }: MashupTileProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const pinLabel = pin?.pinned ? 'Remove from your emoji' : 'Add to your emoji';

  return (
    <div className={css.MashupTile}>
      <button
        type="button"
        className={classNames(css.MashupItem, busy && css.MashupItemBusy)}
        title={label}
        aria-label={`${label} mashup`}
        aria-busy={busy}
        disabled={busy || failed}
        onClick={onPick}
        onMouseEnter={onHover}
        onFocus={onHover}
      >
        {busy && <Spinner variant="Secondary" size="200" />}
        {!busy && failed && <Icon src={Icons.Warning} size="100" />}
        {!busy && !failed && (
          <img
            className={classNames(css.MashupImg, !loaded && css.MashupImgLoading)}
            src={src}
            alt=""
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
          />
        )}
      </button>
      {pin && (
        <button
          type="button"
          className={classNames(css.MashupPinBtn, pin.pinned && css.MashupPinBtnActive)}
          title={pinLabel}
          aria-label={`${pinLabel}: ${label}`}
          aria-pressed={pin.pinned}
          onClick={pin.onToggle}
        >
          <Icon src={Icons.Bookmark} size="50" />
        </button>
      )}
    </div>
  );
}

export type MashupPickerProps = {
  previewAtom: PrimitiveAtom<PreviewData | undefined>;
  /** Receives the uploaded `mxc://` and the mashup's shortcode, in that order —
   *  the same shape as the board's custom emoji callback, so a mashup can be
   *  sent or reacted with by whatever already handles a custom emoji. */
  onMashupSelect: (mxc: string, shortcode: string) => void;
  requestClose: () => void;
};

/**
 * Picks a Google Emoji Kitchen pairing and hands back an `mxc://` for it.
 *
 *   [ 😺 ▾ ] [ 🔍 Mix 😺 with…        ]     the first emoji, and a search for the second
 *   Recent
 *   Mixes with 😺 (573)
 *   ▢ ▢ ▢ ▢ ▢ ▢ ▢ ▢                         finished pictures; a click sends one
 *
 * The first emoji is a button that turns the grid into a list of emoji to choose
 * from, and the one search box always searches what the grid shows. Only real
 * pairings are listed: Kitchen covers 147,000 of the 619×619 possibilities, so a
 * grid of every combination would be mostly dead ends.
 *
 * The thumbnails come straight from `gstatic.com`. Nothing is uploaded until a
 * pairing is picked.
 */
export function MashupPicker({ previewAtom, onMashupSelect, requestClose }: MashupPickerProps) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const setPreview = useSetAtom(previewAtom);
  const uploadMashup = useMashupUpload();
  const stored = useStoredMashups();
  const { isPinned, togglePin } = useMashupPinning();

  const [subjectCodepoint, setSubjectCodepoint] = useState<string | undefined>(
    () => stored[0]?.left ?? defaultSubject()?.codepoint,
  );
  const [search, setSearch] = useState('');
  const query = search.trim();
  const [choosing, setChoosing] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [busyShortcode, setBusyShortcode] = useState<string>();
  const [error, setError] = useState<string>();

  const subject = useMemo(
    () => (subjectCodepoint ? findKitchenEmoji(subjectCodepoint) : undefined) ?? defaultSubject(),
    [subjectCodepoint],
  );

  const choices = useMemo(
    () => (choosing ? kitchenEmojis.filter((item) => matchesQuery(item, query)) : []),
    [choosing, query],
  );

  const combos = useMemo(() => {
    if (!subject) return [];
    const all = kitchenPartners(subject);
    if (!query) return all;
    return all.filter((combo) => matchesQuery(combo.partner, query));
  }, [subject, query]);

  const switchTo = (nextChoosing: boolean) => {
    setChoosing(nextChoosing);
    setSearch('');
    if (!mobileOrTablet()) {
      searchRef.current?.focus();
    }
  };
  const handleChoose = (codepoint: string) => {
    setSubjectCodepoint(codepoint);
    switchTo(false);
  };

  const handlePick = useCallback(
    async (combo: KitchenCombo) => {
      if (!subject || busyShortcode) return;
      const shortcode = mashupShortcode(subject, combo.partner);
      setBusyShortcode(shortcode);
      setError(undefined);
      try {
        const { mxc } = await uploadMashup(subject, combo.partner, combo.url);
        onMashupSelect(mxc, shortcode);
        requestClose();
      } catch (err) {
        setError(errorMessage(err, 'That mashup could not be uploaded. Try again.'));
      } finally {
        setBusyShortcode(undefined);
      }
    },
    [subject, busyShortcode, uploadMashup, onMashupSelect, requestClose],
  );

  const handlePickStored = useCallback(
    (mashup: StoredMashup) => {
      // Already uploaded, so this is only a re-use plus a bump of the recent
      // order. Nothing is awaited: the URI is the part that matters and it is
      // in hand.
      rememberMashup(mx, {
        shortcode: mashup.shortcode,
        left: mashup.left,
        right: mashup.right,
        mxc: mashup.mxc,
        body: mashup.body,
        info: mashup.info,
      });
      onMashupSelect(mashup.mxc, mashup.shortcode);
      requestClose();
    },
    [mx, onMashupSelect, requestClose],
  );

  const storedLabel = useCallback((mashup: StoredMashup): string => {
    const left = findKitchenEmoji(mashup.left);
    const right = findKitchenEmoji(mashup.right);
    // A mashup made by the previous engine has halves Kitchen does not know;
    // its stored description is still exactly right.
    if (left && right) return mashupLabel(left, right);
    return mashup.body;
  }, []);

  const unicode = subject?.emoji.unicode;

  const handleSearchKeyDown: KeyboardEventHandler = (evt) => {
    if (evt.key !== 'Enter' || evt.nativeEvent.isComposing || !query) return;
    evt.preventDefault();
    if (choosing) {
      if (choices[0]) handleChoose(choices[0].codepoint);
      return;
    }
    if (combos[0]) handlePick(combos[0]);
  };

  return (
    <Box className={css.MashupPicker} direction="Column" grow="Yes">
      <Box className={css.PickerToolbar} shrink="No" gap="200" alignItems="Center">
        <Button
          type="button"
          variant="Secondary"
          fill="Soft"
          size="400"
          radii="400"
          aria-pressed={choosing}
          aria-label={`First emoji: ${subject?.emoji.label ?? 'none'}. Change`}
          title="Change the first emoji"
          onClick={() => switchTo(!choosing)}
          after={<Icon src={choosing ? Icons.ChevronTop : Icons.ChevronBottom} size="100" />}
        >
          <span className={css.MashupSubject}>{unicode}</span>
        </Button>
        <Box grow="Yes" direction="Column">
          <Input
            ref={searchRef}
            aria-label={choosing ? 'Search for the first emoji' : 'Search for the second emoji'}
            variant="SurfaceVariant"
            size="400"
            placeholder={choosing ? 'Choose the first emoji' : `Mix ${unicode} with…`}
            maxLength={50}
            after={<Icon src={Icons.Search} size="50" />}
            value={search}
            onChange={(evt: ChangeEvent<HTMLInputElement>) => setSearch(evt.target.value)}
            onKeyDown={handleSearchKeyDown}
            autoFocus={!mobileOrTablet()}
          />
        </Box>
      </Box>

      <Box grow="Yes" className={css.MashupScrollWrap}>
        <Scroll key={`${choosing}-${subject?.codepoint}`} size="400" hideTrack>
          {error && (
            <Text className={css.MashupStatus} role="alert" size="T300" align="Center">
              {error}
            </Text>
          )}

          {choosing && (
            <>
              <EmojiGroupLabelRow
                id={CHOICE_GROUP_ID}
                label={choices.length > 0 ? 'First emoji' : 'No emoji match that search'}
              />
              <EmojiItemRow groupId={CHOICE_GROUP_ID}>
                {choices.map((item) => (
                  <button
                    key={item.codepoint}
                    type="button"
                    className={classNames(
                      css.MashupItem,
                      item.index === subject?.index && css.EmojiItemSelected,
                    )}
                    title={item.emoji.label}
                    aria-label={`Mix ${item.emoji.label}`}
                    aria-pressed={item.index === subject?.index}
                    onClick={() => handleChoose(item.codepoint)}
                  >
                    {item.emoji.unicode}
                  </button>
                ))}
              </EmojiItemRow>
            </>
          )}

          {!choosing && stored.length > 0 && !query && (
            <>
              <EmojiGroupLabelRow id={RECENT_GROUP_ID} label="Recent" />
              <EmojiItemRow groupId={RECENT_GROUP_ID}>
                {stored.slice(0, MAX_RECENT).map((mashup) => (
                  <MashupTile
                    key={mashup.shortcode}
                    src={mxcUrlToHttp(mx, mashup.mxc, useAuthentication) ?? mashup.mxc}
                    label={storedLabel(mashup)}
                    onPick={() => handlePickStored(mashup)}
                    onHover={() =>
                      setPreview({
                        key: mashup.mxc,
                        shortcode: mashup.shortcode,
                        label: storedLabel(mashup),
                      })
                    }
                    pin={{
                      pinned: isPinned(mashup.shortcode),
                      onToggle: () => togglePin(mashup),
                    }}
                  />
                ))}
              </EmojiItemRow>
            </>
          )}

          {!choosing && subject && (
            <>
              <EmojiGroupLabelRow
                id={RESULT_GROUP_ID}
                label={
                  combos.length > 0
                    ? `Mixes with ${unicode} (${combos.length})`
                    : `${unicode} does not mix with anything by that name`
                }
              />
              <EmojiItemRow groupId={RESULT_GROUP_ID}>
                {combos.map((combo) => {
                  const shortcode = mashupShortcode(subject, combo.partner);
                  const label = mashupLabel(subject, combo.partner);
                  return (
                    <MashupTile
                      key={combo.partner.codepoint}
                      src={combo.url}
                      label={label}
                      busy={busyShortcode === shortcode}
                      onPick={() => handlePick(combo)}
                      onHover={() => setPreview({ key: combo.url, shortcode, label })}
                    />
                  );
                })}
              </EmojiItemRow>
            </>
          )}
        </Scroll>
      </Box>
    </Box>
  );
}

export default MashupPicker;
