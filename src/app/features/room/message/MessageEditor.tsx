import { KeyboardEventHandler, MouseEventHandler, useCallback, useEffect, useState } from 'react';
import {
  Box,
  Chip,
  Icon,
  IconButton,
  Icons,
  Line,
  PopOut,
  RectCords,
  Spinner,
  Text,
  as,
  config,
} from 'folds';
import { Editor, Transforms } from 'slate';
import { IContent, IMentions, MatrixEvent, RelationType, Room } from 'matrix-js-sdk';
import type { RoomMessageEventContent } from 'matrix-js-sdk/lib/types';
import { isKeyHotkey } from '../../../utils/is-hotkey';
import {
  AUTOCOMPLETE_PREFIXES,
  AutocompletePrefix,
  AutocompleteQuery,
  CustomEditor,
  EmoticonAutocomplete,
  RoomMentionAutocomplete,
  Toolbar,
  UserMentionAutocomplete,
  createEmoticonElement,
  customHtmlEqualsPlainText,
  getAutocompleteQuery,
  getPrevWordRange,
  htmlToEditorInput,
  moveCursor,
  plainToEditorInput,
  safeFocusEditor,
  toMatrixCustomHTML,
  toPlainText,
  trimCustomHtml,
  useEditor,
  getMentions,
  replaceShortcodeWithEmoji,
} from '../../../components/editor';
import { useSetting } from '../../../state/hooks/settings';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { BUNDLED_URL_PREVIEWS_KEY, rawBundleEntries } from '../../../utils/bundledUrlPreviews';
import {
  buildUrlPreviewBundle,
  bundleForEdit,
  createBundleSource,
} from '../../../utils/bundledUrlPreviewSend';
import { bundleUrlsOf } from '../../../hooks/useComposerUrlPreviews';
import { settingsAtom } from '../../../state/settings';
import { getKeybindDefinition } from '../../../state/keybinds';
import { UseStateProvider } from '../../../components/UseStateProvider';
import { EmojiBoard } from '../../../components/emoji-board';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { getEditedEvent, getMentionContent, trimReplyFromFormattedBody } from '../../../utils/room';
import { hasMediaCaption, isMediaMsgType, withMediaCaption } from '../../../utils/mediaCaption';
import { mobileOrTablet } from '../../../utils/user-agent';
import { useComposingCheck } from '../../../hooks/useComposingCheck';
import { useEmojiShortcodeMap } from '../../../hooks/useEmojiShortcodeMap';

type MessageEditorProps = {
  roomId: string;
  room: Room;
  mEvent: MatrixEvent;
  imagePackRooms?: Room[];
  onCancel: () => void;
};
export const MessageEditor = as<'div', MessageEditorProps>(
  ({ room, roomId, mEvent, imagePackRooms, onCancel, ...props }, ref) => {
    const mx = useMatrixClient();
    const editor = useEditor();
    const [enterForNewline] = useSetting(settingsAtom, 'enterForNewline');
    // Saving an edit answers to the same rebindable key as sending a message.
    // It tested a literal `mod+enter` before, so rebinding `send-message`
    // changed what sent but not what saved. Bare Enter stays governed by
    // `enterForNewline`, as in the composer.
    const [keybinds] = useSetting(settingsAtom, 'keybinds');
    const sendKeys =
      keybinds['send-message'] ?? getKeybindDefinition('send-message')?.defaultKeys ?? 'mod+enter';
    const [globalToolbar] = useSetting(settingsAtom, 'editorToolbar');
    const [isMarkdown] = useSetting(settingsAtom, 'isMarkdown');
    const [discordMarkdown] = useSetting(settingsAtom, 'discordMarkdown');
    const [sendBundledUrlPreviews] = useSetting(settingsAtom, 'sendBundledUrlPreviews');
    const [urlPreview] = useSetting(settingsAtom, 'urlPreview');
    const [encUrlPreview] = useSetting(settingsAtom, 'encUrlPreview');
    const useAuthentication = useMediaAuthentication();
    const [toolbar, setToolbar] = useState(globalToolbar);
    const isComposing = useComposingCheck();

    const [autocompleteQuery, setAutocompleteQuery] =
      useState<AutocompleteQuery<AutocompletePrefix>>();

    const emojiShortcodeMap = useEmojiShortcodeMap(imagePackRooms ?? []);

    const [emojiShortcodeReplace] = useSetting(settingsAtom, 'emojiShortcodeReplace');
    const handleEditorChange = useCallback(() => {
      if (!emojiShortcodeReplace) return;
      // Only look when the change actually introduced a ':'.
      const hasColonInsert = editor.operations.some(
        (op) => op.type === 'insert_text' && op.text.includes(':'),
      );
      if (hasColonInsert) {
        replaceShortcodeWithEmoji(editor, emojiShortcodeMap);
      }
    }, [editor, emojiShortcodeMap, emojiShortcodeReplace]);

    const getPrevContent = useCallback((): IContent => {
      const evtId = mEvent.getId()!;
      const evtTimeline = room.getTimelineForEvent(evtId);
      const editedEvent =
        evtTimeline && getEditedEvent(evtId, mEvent, evtTimeline.getTimelineSet());

      return editedEvent?.getContent()['m.new_content'] ?? mEvent.getContent();
    }, [room, mEvent]);

    // Of a media message only the caption is edited; a file without one starts empty.
    const getPrevBodyAndFormattedBody = useCallback((): [
      string | undefined,
      string | undefined,
      IMentions | undefined,
    ] => {
      const content = getPrevContent();
      const { body, formatted_body: customHtml }: Record<string, unknown> = content;
      if (isMediaMsgType(content.msgtype) && !hasMediaCaption(content)) {
        return [undefined, undefined, undefined];
      }

      const mMentions: IMentions | undefined = content['m.mentions'];

      return [
        typeof body === 'string' ? body : undefined,
        typeof customHtml === 'string' ? customHtml : undefined,
        mMentions,
      ];
    }, [getPrevContent]);

    const [saveState, save] = useAsyncCallback(
      useCallback(async () => {
        const plainText = toPlainText(editor.children, isMarkdown).trim();
        const customHtml = trimCustomHtml(
          toMatrixCustomHTML(editor.children, {
            allowTextFormatting: true,
            allowBlockMarkdown: isMarkdown,
            allowInlineMarkdown: isMarkdown,
            discordMarkdown,
          }),
        );

        const [prevBody, prevCustomHtml, prevMentions] = getPrevBodyAndFormattedBody();

        const prevContent = getPrevContent();
        const isMedia = isMediaMsgType(prevContent.msgtype);

        // An emptied caption removes it; a text message cannot be emptied.
        if (plainText === '' && !(isMedia && prevBody)) return undefined;
        if (prevBody) {
          if (prevCustomHtml && trimReplyFromFormattedBody(prevCustomHtml) === customHtml) {
            return undefined;
          }
          if (
            !prevCustomHtml &&
            prevBody === plainText &&
            customHtmlEqualsPlainText(customHtml, plainText)
          ) {
            return undefined;
          }
        }

        const newContent: IContent = isMedia
          ? withMediaCaption(prevContent, plainText === '' ? undefined : plainText)
          : {
              msgtype: mEvent.getContent().msgtype,
              body: plainText,
            };

        const mentionData = getMentions(mx, roomId, editor);

        prevMentions?.user_ids?.forEach((prevMentionId) => {
          mentionData.users.add(prevMentionId);
        });

        const mMentions = getMentionContent(Array.from(mentionData.users), mentionData.room);
        newContent['m.mentions'] = mMentions;

        if (plainText !== '' && !customHtmlEqualsPlainText(customHtml, plainText)) {
          newContent.format = 'org.matrix.custom.html';
          newContent.formatted_body = customHtml;
        }

        // MSC4095: the edit carries its own bundle in m.new_content.
        delete newContent[BUNDLED_URL_PREVIEWS_KEY];
        const newUrls = bundleUrlsOf(plainText, newContent.formatted_body);
        const oldUrls = prevBody ? bundleUrlsOf(prevBody, prevCustomHtml) : [];
        const encrypted = room.hasEncryptionStateEvent();
        const sendPreviews = sendBundledUrlPreviews && (encrypted ? encUrlPreview : urlPreview);
        const bundle = await bundleForEdit(
          newUrls,
          oldUrls,
          rawBundleEntries(prevContent),
          sendPreviews
            ? (urls) =>
                buildUrlPreviewBundle(
                  urls,
                  new Set(),
                  (url) => createBundleSource(mx, url, encrypted, useAuthentication).source,
                )
            : undefined,
        );
        if (bundle) newContent[BUNDLED_URL_PREVIEWS_KEY] = bundle;

        const content: IContent = {
          ...newContent,
          body: `* ${newContent.body}`,
          'm.new_content': newContent,
          'm.relates_to': {
            event_id: mEvent.getId(),
            rel_type: RelationType.Replace,
          },
        };

        // sendMessage() is typed to RoomMessageEventContent, which models a plain
        // message body — not the m.new_content / m.relates_to edit envelope this
        // builds. IContent is the SDK's own general event-content shape and is what
        // the wire format actually expects here.
        return mx.sendMessage(roomId, content as RoomMessageEventContent);
      }, [
        mx,
        editor,
        roomId,
        mEvent,
        isMarkdown,
        discordMarkdown,
        getPrevContent,
        getPrevBodyAndFormattedBody,
        room,
        sendBundledUrlPreviews,
        urlPreview,
        encUrlPreview,
        useAuthentication,
      ]),
    );

    const handleSave = useCallback(() => {
      if (saveState.status !== AsyncStatus.Loading) {
        save();
      }
    }, [saveState, save]);

    const handleKeyDown: KeyboardEventHandler = useCallback(
      (evt) => {
        if (
          (isKeyHotkey(sendKeys, evt) || (!enterForNewline && isKeyHotkey('enter', evt))) &&
          !isComposing(evt)
        ) {
          evt.preventDefault();
          handleSave();
        }
        if (isKeyHotkey('escape', evt)) {
          evt.preventDefault();
          onCancel();
        }
      },
      [onCancel, handleSave, enterForNewline, isComposing, sendKeys],
    );

    const handleKeyUp: KeyboardEventHandler = useCallback(
      (evt) => {
        if (isKeyHotkey('escape', evt)) {
          evt.preventDefault();
          return;
        }

        const prevWordRange = getPrevWordRange(editor);
        const query = prevWordRange
          ? getAutocompleteQuery<AutocompletePrefix>(editor, prevWordRange, AUTOCOMPLETE_PREFIXES)
          : undefined;
        setAutocompleteQuery(query);
      },
      [editor],
    );

    const handleCloseAutocomplete = useCallback(() => {
      safeFocusEditor(editor);
      setAutocompleteQuery(undefined);
    }, [editor]);

    const handleEmoticonSelect = (key: string, shortcode: string, label?: string) => {
      editor.insertNode(createEmoticonElement(key, shortcode, label));
      moveCursor(editor);
    };

    useEffect(() => {
      const [body, customHtml] = getPrevBodyAndFormattedBody();

      const initialValue =
        typeof customHtml === 'string'
          ? htmlToEditorInput(customHtml, isMarkdown)
          : plainToEditorInput(typeof body === 'string' ? body : '', isMarkdown);

      Transforms.select(editor, {
        anchor: Editor.start(editor, []),
        focus: Editor.end(editor, []),
      });

      editor.insertFragment(initialValue);
      if (!mobileOrTablet()) safeFocusEditor(editor);
    }, [editor, getPrevBodyAndFormattedBody, isMarkdown]);

    useEffect(() => {
      if (saveState.status === AsyncStatus.Success) {
        onCancel();
      }
    }, [saveState, onCancel]);

    return (
      <div {...props} ref={ref}>
        {autocompleteQuery?.prefix === AutocompletePrefix.RoomMention && (
          <RoomMentionAutocomplete
            roomId={roomId}
            editor={editor}
            query={autocompleteQuery}
            requestClose={handleCloseAutocomplete}
          />
        )}
        {autocompleteQuery?.prefix === AutocompletePrefix.UserMention && (
          <UserMentionAutocomplete
            room={room}
            editor={editor}
            query={autocompleteQuery}
            requestClose={handleCloseAutocomplete}
          />
        )}
        {autocompleteQuery?.prefix === AutocompletePrefix.Emoticon && (
          <EmoticonAutocomplete
            imagePackRooms={imagePackRooms || []}
            editor={editor}
            query={autocompleteQuery}
            requestClose={handleCloseAutocomplete}
          />
        )}
        <CustomEditor
          editor={editor}
          placeholder="Edit message..."
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onChange={handleEditorChange}
          bottom={
            <>
              <Box
                style={{ padding: config.space.S200, paddingTop: 0 }}
                alignItems="End"
                justifyContent="SpaceBetween"
                gap="100"
              >
                <Box gap="Inherit">
                  <IconButton
                    aria-label={toolbar ? 'Hide formatting' : 'Show formatting'}
                    variant="SurfaceVariant"
                    size="300"
                    radii="300"
                    onClick={() => setToolbar(!toolbar)}
                  >
                    <Icon size="400" src={toolbar ? Icons.AlphabetUnderline : Icons.Alphabet} />
                  </IconButton>
                  <UseStateProvider initial={undefined}>
                    {(anchor: RectCords | undefined, setAnchor) => (
                      <PopOut
                        anchor={anchor}
                        alignOffset={-8}
                        position="Top"
                        align="Start"
                        content={
                          <EmojiBoard
                            imagePackRooms={imagePackRooms ?? []}
                            returnFocusOnDeactivate={false}
                            onEmojiSelect={handleEmoticonSelect}
                            onCustomEmojiSelect={handleEmoticonSelect}
                            requestClose={() => {
                              setAnchor((v) => {
                                if (v) {
                                  if (!mobileOrTablet()) safeFocusEditor(editor);
                                  return undefined;
                                }
                                return v;
                              });
                            }}
                          />
                        }
                      >
                        <IconButton
                          aria-label="Emoji"
                          aria-haspopup="dialog"
                          aria-expanded={anchor !== undefined}
                          aria-pressed={anchor !== undefined}
                          onClick={
                            ((evt) =>
                              setAnchor(
                                evt.currentTarget.getBoundingClientRect(),
                              )) as MouseEventHandler<HTMLButtonElement>
                          }
                          variant="SurfaceVariant"
                          size="300"
                          radii="300"
                        >
                          <Icon size="400" src={Icons.Smile} filled={anchor !== undefined} />
                        </IconButton>
                      </PopOut>
                    )}
                  </UseStateProvider>
                </Box>
                <Box gap="Inherit">
                  <Chip onClick={onCancel} variant="SurfaceVariant" radii="Pill">
                    <Text size="B300">Cancel</Text>
                  </Chip>
                  <Chip
                    onClick={handleSave}
                    variant="Primary"
                    radii="Pill"
                    disabled={saveState.status === AsyncStatus.Loading}
                    outlined
                    before={
                      saveState.status === AsyncStatus.Loading ? (
                        <Spinner variant="Primary" fill="Soft" size="100" />
                      ) : undefined
                    }
                  >
                    <Text size="B300">Save</Text>
                  </Chip>
                </Box>
              </Box>
              {toolbar && (
                <div>
                  <Line variant="SurfaceVariant" size="300" />
                  <Toolbar />
                </div>
              )}
            </>
          }
        />
      </div>
    );
  },
);
