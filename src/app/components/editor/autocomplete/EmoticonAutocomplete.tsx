import { useEffect, useMemo } from 'react';
import { Editor } from 'slate';
import { Box, Text, toRem } from 'folds';
import { Room } from 'matrix-js-sdk';

import { AutocompleteQuery } from './autocompleteQuery';
import { AutocompleteMenu } from './AutocompleteMenu';
import { AutocompleteItem } from './AutocompleteItem';
import { useAutocompleteNavigation } from './useAutocompleteNavigation';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { UseAsyncSearchOptions, useAsyncSearch } from '../../../hooks/useAsyncSearch';
import { createEmoticonElement, moveCursor, replaceWithElement, safeFocusEditor } from '../utils';
import { useRecentEmoji } from '../../../hooks/useRecentEmoji';
import { useRelevantImagePacks } from '../../../hooks/useImagePacks';
import { IEmoji, emojis, getEmojiUnicodeForTone } from '../../../plugins/emoji';
import { mxcUrlToHttp } from '../../../utils/matrix';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { ImageUsage, PackImageReader } from '../../../plugins/custom-emoji';
import { getEmoticonSearchStr } from '../../../plugins/utils';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';

type EmoticonCompleteHandler = (key: string, shortcode: string, alt?: string) => void;

type EmoticonSearchItem = PackImageReader | IEmoji;

type EmoticonAutocompleteProps = {
  imagePackRooms: Room[];
  editor: Editor;
  query: AutocompleteQuery<string>;
  requestClose: () => void;
};

const SEARCH_OPTIONS: UseAsyncSearchOptions = {
  matchOptions: {
    contain: true,
  },
};

export function EmoticonAutocomplete({
  imagePackRooms,
  editor,
  query,
  requestClose,
}: EmoticonAutocompleteProps) {
  const [skinTone] = useSetting(settingsAtom, 'emojiSkinTone');
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();

  const imagePacks = useRelevantImagePacks(ImageUsage.Emoticon, imagePackRooms);
  const recentEmoji = useRecentEmoji(mx, 20);

  const searchList = useMemo(() => {
    const list: Array<EmoticonSearchItem> = [];
    return list.concat(
      imagePacks.flatMap((pack) => pack.getImages(ImageUsage.Emoticon)),
      emojis,
    );
  }, [imagePacks]);

  const [result, search, resetSearch] = useAsyncSearch(
    searchList,
    getEmoticonSearchStr,
    SEARCH_OPTIONS,
  );
  const autoCompleteEmoticon = result ? result.items.slice(0, 20) : recentEmoji;

  useEffect(() => {
    if (query.text) search(query.text);
    else resetSearch();
  }, [query.text, search, resetSearch]);

  const handleAutocomplete: EmoticonCompleteHandler = (key, shortcode, alt) => {
    const emoticonEl = createEmoticonElement(key, shortcode, alt);
    replaceWithElement(editor, query.range, emoticonEl);
    moveCursor(editor, true);
    safeFocusEditor(editor);
    requestClose();
  };

  const accept = (index: number) => {
    const emoticon = autoCompleteEmoticon[index];
    if (!emoticon) {
      return;
    }
    const key = 'url' in emoticon ? emoticon.url : getEmojiUnicodeForTone(emoticon, skinTone);
    handleAutocomplete(key, emoticon.shortcode, 'url' in emoticon ? emoticon.body : undefined);
  };

  const activeIndex = useAutocompleteNavigation({
    count: autoCompleteEmoticon.length,
    resetKey: query.text,
    accept,
  });

  return autoCompleteEmoticon.length === 0 ? null : (
    <AutocompleteMenu headerContent={<Text size="L400">Emojis</Text>} requestClose={requestClose}>
      {autoCompleteEmoticon.map((emoticon, index) => {
        const isCustomEmoji = 'url' in emoticon;
        const key = isCustomEmoji ? emoticon.url : getEmojiUnicodeForTone(emoticon, skinTone);
        const alt = isCustomEmoji ? emoticon.body : undefined;
        const customEmojiUrl = mxcUrlToHttp(mx, key, useAuthentication);

        return (
          <AutocompleteItem
            key={emoticon.shortcode + key}
            active={index === activeIndex}
            onSelect={() => handleAutocomplete(key, emoticon.shortcode, alt)}
            before={
              isCustomEmoji && customEmojiUrl ? (
                <Box
                  shrink="No"
                  as="img"
                  src={customEmojiUrl}
                  alt={emoticon.shortcode}
                  style={{ width: toRem(24), height: toRem(24), objectFit: 'contain' }}
                />
              ) : (
                <Box
                  shrink="No"
                  as="span"
                  display="InlineFlex"
                  style={{ fontSize: toRem(24), lineHeight: toRem(24) }}
                >
                  {key}
                </Box>
              )
            }
          >
            <Text style={{ flexGrow: 1 }} size="B400" truncate>
              :{emoticon.shortcode}:
            </Text>
          </AutocompleteItem>
        );
      })}
    </AutocompleteMenu>
  );
}
