import type { Settings } from '../../../state/settings';
import { isTauri } from '../../../utils/desktop-notifications';
import { KeySymbol } from '../../../utils/key-symbol';
import { isMacOS } from '../../../utils/user-agent';

/**
 * Where every setting lives: page, section, order, wording, and what it
 * depends on. The pages are drawn from this and the settings search reads it,
 * so a setting is written down once and cannot be findable in one and missing
 * from the other. `catalog.test.ts` holds it to one home per setting.
 *
 * A plain switch needs only its text and the key it stores. Anything else
 * names a control or a block that `controls.tsx` maps to a component; this
 * file stays free of React so the tests can load it.
 */

export enum SettingsPages {
  Profile = 'profile',
  Account = 'account',
  Devices = 'devices',
  Privacy = 'privacy',
  Notifications = 'notifications',
  Appearance = 'appearance',
  Sidebar = 'sidebar',
  Messages = 'messages',
  Composer = 'composer',
  Media = 'media',
  EmojisStickers = 'emojis-stickers',
  VoiceCalls = 'voice-calls',
  Search = 'search',
  Keybinds = 'keybinds',
  CustomCss = 'custom-css',
  DesktopApp = 'desktop-app',
  DeveloperTools = 'developer-tools',
  About = 'about',
}

/** A control that sits beside its title. */
export enum SettingControl {
  AutoJoinSpaceRooms = 'auto-join-space-rooms',
  DarkTheme = 'dark-theme',
  DefaultInboxTab = 'default-inbox-tab',
  Design = 'design',
  GifProvider = 'gif-provider',
  GroupLinkPreviews = 'group-link-previews',
  InlineVideoHosts = 'inline-video-hosts',
  LightTheme = 'light-theme',
  MessageLayout = 'message-layout',
  MessageSpacing = 'message-spacing',
  PageZoom = 'page-zoom',
  PipedInstance = 'piped-instance',
  ReadReceiptStyle = 'read-receipt-style',
  Theme = 'theme',
}

/** A group that shares state or a server request, and so draws its own rows. */
export enum SettingBlock {
  AllMessages = 'all-messages',
  Audio = 'audio',
  Autostart = 'autostart',
  BlockedUsers = 'blocked-users',
  ChangePassword = 'change-password',
  ContactInformation = 'contact-information',
  CustomCss = 'custom-css',
  DateFormat = 'date-format',
  DeactivateAccount = 'deactivate-account',
  EmojiPacks = 'emoji-packs',
  IdentityServer = 'identity-server',
  InvitePrivacy = 'invite-privacy',
  KeywordMessages = 'keyword-messages',
  MatrixId = 'matrix-id',
  MediaPreviews = 'media-previews',
  PolicyLists = 'policy-lists',
  Profile = 'profile',
  PushDiagnostics = 'push-diagnostics',
  ResetNotification = 'reset-notification',
  RichPresence = 'rich-presence',
  SearchIndex = 'search-index',
  SpecialMessages = 'special-messages',
  Spellcheck = 'spellcheck',
  SystemNotification = 'system-notification',
}

export enum SettingPlatform {
  /** The Tauri app on a computer. */
  Desktop = 'desktop',
  Android = 'android',
  /** Anything but a phone-sized screen. */
  NotPhone = 'not-phone',
}

type BooleanKey = {
  [K in keyof Settings]-?: NonNullable<Settings[K]> extends boolean ? K : never;
}[keyof Settings];

/** The setting is off limits, and says why, until `setting` holds `is`. */
export type SettingNeed = { setting: keyof Settings; is: unknown; reason: string };

export type SettingEntry = {
  title: string;
  description?: string | (() => string);
  toggle?: BooleanKey;
  /** The switch shows the opposite of what is stored. */
  inverted?: boolean;
  control?: SettingControl;
  /** The control goes below the text, at full width. */
  stacked?: boolean;
  needs?: SettingNeed[];
  platform?: SettingPlatform;
};
export type SettingBlockEntry = {
  block: SettingBlock;
  /** The titles inside it, for the search. */
  covers: string[];
  platform?: SettingPlatform;
};
export type SettingLink = { link: SettingsPages; text: string };
export type SettingItem = SettingEntry | SettingBlockEntry | SettingLink;

export type SettingsSection = { title?: string; items: SettingItem[] };
export type SettingsPageDef = {
  id: SettingsPages;
  name: string;
  /** Shown under the name where the menu is the whole screen. */
  hint: string;
  platform?: SettingPlatform;
} & (
  | { sections: SettingsSection[]; ownPage?: undefined; covers?: undefined }
  | {
      /** A page that replaces itself with an editor or has header buttons, so it is written by hand. */
      ownPage: true;
      covers: string[];
      sections?: undefined;
    }
);
export type SettingsGroup = { title: string; pages: SettingsPageDef[] };

const REDDIT_IN_APP =
  "Play a linked Reddit post's video, or show its image or gallery, inline instead of the site's link card. Sends the post number and your IP address to embed.reddit.com, and lets the sender of a link see when you view it.";
const REDDIT_IN_BROWSER =
  "Play a linked Reddit post's video, or show its image, inline instead of the site's link card. Asks vxreddit.com for the post — from this browser where it allows that (Firefox, which also gets whole galleries), otherwise through your homeserver's link preview. Videos stream from v.redd.it with your IP address, and the sender of a link can see when you view it.";

export const SETTINGS_MENU: SettingsGroup[] = [
  {
    title: 'You',
    pages: [
      {
        id: SettingsPages.Profile,
        name: 'Profile',
        hint: 'Name, picture, status, activity',
        sections: [
          {
            items: [
              {
                block: SettingBlock.Profile,
                covers: [
                  'Display Name',
                  'Status',
                  'Pronouns',
                  'Time Zone',
                  'Biography',
                  'Banner',
                  'Avatar',
                ],
              },
            ],
          },
          {
            title: 'Activity',
            items: [
              {
                title: 'Show Rich Presence',
                description:
                  'Show what other people are listening to or playing, when they publish it.',
                toggle: 'showRichPresence',
              },
              {
                block: SettingBlock.RichPresence,
                covers: [
                  'Publish Rich Presence',
                  'Apps That Can Add to Your Activity',
                  'Allow New Apps',
                ],
                platform: SettingPlatform.Desktop,
              },
              {
                title: 'Away When Idle',
                description:
                  'Show as away after 5 minutes without mouse, keyboard or touch input in Prinny, and online again when you return. A presence you set yourself is left alone.',
                toggle: 'idleAway',
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Account,
        name: 'Account',
        hint: 'Email, password, identity server',
        sections: [
          { items: [{ block: SettingBlock.MatrixId, covers: ['Matrix ID'] }] },
          {
            items: [
              {
                block: SettingBlock.ContactInformation,
                covers: ['Email Addresses', 'Phone Numbers'],
              },
            ],
          },
          { items: [{ block: SettingBlock.IdentityServer, covers: ['Identity Server'] }] },
          { items: [{ block: SettingBlock.ChangePassword, covers: ['Change Password'] }] },
          { items: [{ block: SettingBlock.DeactivateAccount, covers: ['Deactivate Account'] }] },
        ],
      },
      {
        id: SettingsPages.Devices,
        name: 'Devices',
        hint: 'Sessions, verification, key backup',
        ownPage: true,
        covers: [
          'Device Verification',
          'Only Verified Sessions',
          'Ask Before Restoring Backup',
          'Verify After Sign-In',
          'Link New Device',
          'Device Dashboard',
          'Export Messages Data',
          'Import Messages Data',
          'Export Identity Keys',
          'Import Identity Keys',
        ],
      },
      {
        id: SettingsPages.Privacy,
        name: 'Privacy & Safety',
        hint: 'Receipts, invites, blocking',
        sections: [
          {
            title: 'What Others See',
            items: [
              {
                title: "Don't Send My Read Receipts",
                description:
                  "Send your read receipts privately, so nobody is told how far you have read. You still see everyone else's.",
                toggle: 'hideReadReceipts',
              },
              {
                title: 'Pause Read Receipts When Idle',
                description:
                  'After the same 5 minutes, stop marking new messages as read until you return, even if Prinny is still open on that room.',
                toggle: 'idlePausesReadReceipts',
              },
              {
                title: "Don't Send My Typing Notifications",
                description:
                  "Stop telling rooms when you are composing a message. You still see everyone else's.",
                toggle: 'hideTypingStatus',
              },
              {
                title: 'Hide Window From Screen Capture',
                description:
                  'Asks the system to leave this window out of screenshots and screen recordings. Works on Windows and macOS; most Linux desktops ignore it.',
                toggle: 'contentProtection',
                platform: SettingPlatform.Desktop,
              },
            ],
          },
          {
            title: 'What You See',
            items: [
              {
                title: "Hide Other People's Read Receipts",
                description:
                  'Stop showing who has read up to where. Independent of whether you send your own.',
                toggle: 'hideOthersReadReceipts',
              },
              {
                title: "Hide Other People's Typing Notifications",
                description: 'Stop showing the “X is typing…” line under the conversation.',
                toggle: 'hideOthersTypingStatus',
              },
            ],
          },
          {
            title: 'Invites',
            items: [
              {
                block: SettingBlock.InvitePrivacy,
                covers: ['Block All Incoming Invites', 'Show Avatars in Invites'],
              },
            ],
          },
          { items: [{ block: SettingBlock.BlockedUsers, covers: ['Block a User'] }] },
          {
            items: [
              {
                block: SettingBlock.PolicyLists,
                covers: ['Use Policy Lists', 'My Ban List', 'Subscribed Lists'],
              },
            ],
          },
          {
            items: [
              {
                link: SettingsPages.Media,
                text: 'Link previews and embeds that contact other services are in Media & Links.',
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Notifications,
        name: 'Notifications',
        hint: 'Alerts, sounds, keywords',
        sections: [
          {
            items: [
              {
                block: SettingBlock.SystemNotification,
                covers: [
                  'Notifications',
                  'Notification Sound',
                  'Sound Pack',
                  'Hide Message Content',
                  'Email Notification',
                ],
              },
            ],
          },
          {
            items: [
              {
                block: SettingBlock.PushDiagnostics,
                covers: ['Background Notifications'],
                platform: SettingPlatform.Android,
              },
            ],
          },
          {
            items: [
              {
                block: SettingBlock.AllMessages,
                covers: ['1-to-1 Chats', '1-to-1 Chats (Encrypted)', 'Rooms', 'Rooms (Encrypted)'],
              },
            ],
          },
          {
            items: [
              {
                block: SettingBlock.SpecialMessages,
                covers: [
                  'Mention User ID',
                  'Contains Displayname',
                  'Contains Username',
                  'Mention @room',
                  'Contains @room',
                ],
              },
            ],
          },
          { items: [{ block: SettingBlock.KeywordMessages, covers: ['Add Keyword'] }] },
          { items: [{ block: SettingBlock.ResetNotification, covers: ['Reset Notifications'] }] },
        ],
      },
    ],
  },
  {
    title: 'App',
    pages: [
      {
        id: SettingsPages.Appearance,
        name: 'Appearance',
        hint: 'Design, theme, zoom, dates',
        sections: [
          {
            title: 'Design',
            items: [
              {
                title: 'Design',
                description: 'Prinny Classic is the original look. Both use your theme.',
                control: SettingControl.Design,
              },
            ],
          },
          {
            title: 'Theme',
            items: [
              {
                title: 'System Theme',
                description: 'Choose between light and dark theme based on system preference.',
                toggle: 'useSystemTheme',
              },
              {
                title: 'Light Theme',
                control: SettingControl.LightTheme,
                needs: [{ setting: 'useSystemTheme', is: true, reason: 'Needs System Theme.' }],
              },
              {
                title: 'Dark Theme',
                control: SettingControl.DarkTheme,
                needs: [{ setting: 'useSystemTheme', is: true, reason: 'Needs System Theme.' }],
              },
              {
                title: 'Theme',
                description: 'Theme to use when system theme is not enabled.',
                control: SettingControl.Theme,
                stacked: true,
                needs: [
                  { setting: 'useSystemTheme', is: false, reason: 'System Theme picks the theme.' },
                ],
              },
              {
                title: 'More Themes',
                description:
                  'Add 22 more dark themes to the theme lists: Ayu, Catppuccin, Dracula, Everforest, Gruvbox, Kanagawa, Nord, Rosé Pine, Tokyo Night, OLED Midnight and Catthode.',
                toggle: 'extraThemes',
              },
              { title: 'Monochrome Mode', toggle: 'monochromeMode' },
            ],
          },
          {
            title: 'Text and Size',
            items: [
              { title: 'Page Zoom', control: SettingControl.PageZoom },
              {
                title: 'Readable Text Colours',
                description:
                  "Adjust coloured text in other people's messages so it stays readable on your theme, as role colours already are. Text with its own background colour is shown as sent.",
                toggle: 'readableColors',
              },
              { title: 'Legacy Username Color', toggle: 'legacyUsernameColor' },
              { title: 'Twitter Emoji', toggle: 'twitterEmoji' },
            ],
          },
          {
            title: 'Motion',
            items: [
              {
                title: 'Low Animation Mode',
                description:
                  'Stop media autoplaying — hover to play — and disable interface animation.',
                toggle: 'lowAnimationMode',
              },
            ],
          },
          {
            title: 'Date and Time',
            items: [
              { title: '24-Hour Time Format', toggle: 'hour24Clock' },
              { block: SettingBlock.DateFormat, covers: ['Date Format'] },
            ],
          },
          {
            items: [
              {
                link: SettingsPages.CustomCss,
                text: 'Go further with your own stylesheet in Custom CSS.',
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Sidebar,
        name: 'Sidebar',
        hint: 'Room list, spaces, top bar, badges',
        sections: [
          {
            title: 'Room List',
            items: [
              {
                title: 'Compact Room List',
                description:
                  'Shorter rows and category headers in the room list, to fit more rooms on screen.',
                toggle: 'compactRoomList',
              },
              {
                title: 'Room List Sections',
                description:
                  "Group rooms into your own sections (New Section in a list's menu, or Move to Section on a room). They are kept in your account in Element's format, so Element shows the same sections; turning this on also shows sections made in Element. A room is in one place at a time, as in Element: moving it into a section unpins it, and pinning it takes it out of its section.",
                toggle: 'roomListSections',
              },
              {
                title: 'Unified Home Sidebar',
                description:
                  'List direct messages and spaceless rooms together in one Home slot instead of two tabs.',
                toggle: 'unifiedHomeSidebar',
              },
              {
                title: 'Rooms Space',
                description:
                  'Give spaceless rooms their own entry in the space rail. Home then lists your direct messages.',
                toggle: 'roomsPseudoSpace',
              },
            ],
          },
          {
            title: 'Space Bar',
            items: [
              {
                title: 'Direct Message Rail Buttons',
                description:
                  'Show unread direct messages as avatar buttons under Home in the client rail.',
                toggle: 'dmRailButtons',
              },
              {
                title: 'Unread Pills in the Space Bar',
                description:
                  'A space with unread messages gets a small pill beside it instead of a badge. Only mentions get a count, in the corner.',
                toggle: 'spaceUnreadPill',
              },
              {
                title: 'Red Mention Badges',
                description:
                  'Show unread badges for mentions and highlights in red instead of green.',
                toggle: 'redMentionBadges',
              },
            ],
          },
          {
            title: 'Top Bar',
            items: [
              {
                title: 'Top Bar',
                description: 'A full-width bar above the sidebar carrying the inbox.',
                toggle: 'topBar',
              },
              {
                title: 'Profile Controls in Top Bar',
                description: 'Move your avatar and status controls into the top bar.',
                toggle: 'topBarProfile',
                needs: [{ setting: 'topBar', is: true, reason: 'Needs Top Bar.' }],
              },
              {
                title: 'Profile Menu',
                description:
                  'Click your profile in the top bar for your card, an Online / Away / Invisible picker, Edit Profile and Copy User ID.',
                toggle: 'presencePicker',
                needs: [
                  { setting: 'topBar', is: true, reason: 'Needs Top Bar.' },
                  {
                    setting: 'topBarProfile',
                    is: true,
                    reason: 'Needs Profile Controls in Top Bar.',
                  },
                ],
              },
            ],
          },
          {
            title: 'Inbox',
            items: [
              {
                title: 'Default Inbox Tab',
                description:
                  'Which tab the Inbox opens on, from the sidebar or from its own address.',
                control: SettingControl.DefaultInboxTab,
              },
            ],
          },
          {
            title: 'Spaces',
            items: [
              {
                title: 'Auto Join Space Rooms',
                description:
                  'Join the rooms a space lists, including rooms added later: in every space, or only in spaces whose admins ask for it. A large space means many joins. Choose per space from its menu. Applies on all your devices.',
                control: SettingControl.AutoJoinSpaceRooms,
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Messages,
        name: 'Messages',
        hint: 'Layout, timestamps, receipts, events',
        sections: [
          {
            title: 'Layout',
            items: [
              { title: 'Message Layout', control: SettingControl.MessageLayout, stacked: true },
              {
                title: 'Your Messages on the Right',
                description: 'Show your own messages on the right side, in your accent colour.',
                toggle: 'bubbleOwnRight',
                needs: [{ setting: 'messageLayout', is: 2, reason: 'Bubble layout only.' }],
              },
              { title: 'Message Spacing', control: SettingControl.MessageSpacing },
              {
                title: 'Show All Timestamps',
                description:
                  'Show the time beside every message in a group, not only the first one. Compact layout already does.',
                toggle: 'showAllTimestamps',
              },
              {
                title: 'Fade Only the Text While Sending',
                description:
                  'A message on its way fades just its content; the name, time and sending clock stay at full strength. Off fades the whole message.',
                toggle: 'dimSendingBodyOnly',
              },
            ],
          },
          {
            title: 'Read Receipts',
            items: [
              {
                title: 'Read Receipt Style',
                description:
                  "Default shows who's following live. Element shows avatar dots at each person's last-read message.",
                control: SettingControl.ReadReceiptStyle,
              },
            ],
          },
          {
            title: 'Threads and Reactions',
            items: [
              {
                title: 'Show Thread Replies in the Room',
                description:
                  "Replies inside a thread also appear in the room's timeline. Turn off to see them only in the thread, under the message's reply count; reading the room then leaves those threads unread until you open them.",
                toggle: 'threadRepliesInTimeline',
              },
              {
                title: 'Keep Reaction Picker Open',
                description:
                  'After you react to a message, the emoji picker stays open so you can add more reactions. Close it with Escape or by clicking outside.',
                toggle: 'keepReactionPickerOpen',
              },
              {
                title: 'Reply With Double-Click',
                description: 'Double-click a message to reply to it.',
                toggle: 'replyOnDoubleClick',
              },
            ],
          },
          {
            title: 'Room Events',
            items: [
              { title: 'Hide Membership Change', toggle: 'hideMembershipEvents' },
              {
                title: 'Group Membership Changes',
                description:
                  'Collapse several joins, leaves and profile changes in a row into one expandable summary line.',
                toggle: 'groupMembershipEvents',
                needs: [
                  {
                    setting: 'hideMembershipEvents',
                    is: false,
                    reason: 'Turn off Hide Membership Change to use this.',
                  },
                ],
              },
              { title: 'Hide Profile Change', toggle: 'hideNickAvatarEvents' },
            ],
          },
          {
            title: 'Bots and Maths',
            items: [
              {
                title: 'Show Bot Buttons',
                description:
                  "Draw the buttons bots attach to their messages. Turn this off and the message's plain-text list of options is shown instead, which bots send anyway.",
                toggle: 'renderBotKeyboards',
              },
              {
                title: 'Confirm Bot Links',
                description:
                  "Ask before opening a link from a bot's button, showing the site it really goes to. The button's label is written by whoever sent it; the address is not.",
                toggle: 'confirmBotUrls',
                needs: [
                  { setting: 'renderBotKeyboards', is: true, reason: 'Needs Show Bot Buttons.' },
                ],
              },
              {
                title: 'Render LaTeX Maths',
                description:
                  "Draw formulas sent as LaTeX instead of showing the sender's plain-text fallback.",
                toggle: 'renderMaths',
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Composer,
        name: 'Composer',
        hint: 'Sending, formatting, spelling',
        sections: [
          {
            title: 'Sending',
            items: [
              {
                title: 'ENTER for Newline',
                description: () =>
                  `Use ${isMacOS() ? KeySymbol.Command : 'Ctrl'} + ENTER to send message and ENTER for newline.`,
                toggle: 'enterForNewline',
              },
              {
                title: 'Scroll to Bottom on Send',
                description:
                  'When you send a message while scrolled up, jump back down to the live timeline so your message comes into view.',
                toggle: 'scrollOnSend',
              },
              {
                title: 'Send Long Pastes as a File',
                description:
                  'Pasting more than 4,000 characters attaches the text as message.txt instead of putting it in the message box.',
                toggle: 'longPasteAsFile',
              },
              {
                title: 'Send Attachments as a Gallery',
                description:
                  'Several files sent at once become one message with a grid of them (MSC4274) instead of one message each. The msgtype is still unstable, so clients that have not implemented it show only the filenames — galleries you receive always render either way.',
                toggle: 'galleryUploads',
              },
              {
                title: 'Attach Link Previews to Messages',
                description:
                  "Previews of the links you send go inside the message, shown above the composer before you send, where you can remove them. Other people's apps then need not fetch them, which keeps links in encrypted rooms away from their homeservers. In encrypted rooms each preview image is encrypted and uploaded with the message.",
                toggle: 'sendBundledUrlPreviews',
              },
            ],
          },
          {
            title: 'Formatting',
            items: [
              { title: 'Markdown Formatting', toggle: 'isMarkdown' },
              {
                title: 'Discord Markdown',
                description:
                  'Write markdown the way Discord reads it: headings stop at ###, a quote needs a space after >, >>> quotes the rest of the message, -# makes small text, * and _ italics skip 2 * 3 and snake_case, and <link> hides the brackets. Enter inside an unclosed ``` block adds a line. Other apps see the result, for example -# arrives as subscript.',
                toggle: 'discordMarkdown',
                needs: [{ setting: 'isMarkdown', is: true, reason: 'Needs Markdown Formatting.' }],
              },
              {
                title: 'Replace Emoji Shortcodes',
                description:
                  'Turn :shortcode: into an emoji as you type, without the autocomplete menu.',
                toggle: 'emojiShortcodeReplace',
              },
            ],
          },
          {
            title: 'Spelling',
            items: [
              {
                block: SettingBlock.Spellcheck,
                covers: [
                  'Spellchecker',
                  'English Dialect',
                  'Check Grammar and Style',
                  'Personal Dictionary',
                ],
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Media,
        name: 'Media & Links',
        hint: 'Autoload, link previews, embeds',
        sections: [
          {
            title: 'Photos and Video',
            items: [
              { block: SettingBlock.MediaPreviews, covers: ['Show Media Previews'] },
              { title: 'Load Media Automatically', toggle: 'mediaAutoLoad' },
              {
                title: 'Open Media in Feed',
                description:
                  "Tapping a photo or video opens the room's media feed at it — swipe up for the next attachment. Off opens the single-image viewer instead.",
                toggle: 'mediaFeedViewer',
              },
              {
                title: 'Inline Video Hosts',
                description:
                  'Comma-separated hosts whose direct video links play in place instead of showing a preview card. Empty means none — a video plays only from a host you name here.',
                control: SettingControl.InlineVideoHosts,
                stacked: true,
              },
              {
                title: 'Show Maps for Locations',
                description:
                  'Draw location messages as a map. Every map fetches tiles from whoever serves the map style, disclosing your IP address and what you are looking at.',
                toggle: 'showMaps',
              },
            ],
          },
          {
            title: 'Link Previews',
            items: [
              {
                title: 'URL Preview',
                description: 'Show a card for links in messages.',
                toggle: 'urlPreview',
              },
              {
                title: 'Group Link Previews',
                description:
                  'Two or more link previews in a row become a grid of tiles; click one to open its full preview. Across Messages also joins links someone sends one after another.',
                control: SettingControl.GroupLinkPreviews,
                needs: [{ setting: 'urlPreview', is: true, reason: 'Needs URL Preview.' }],
              },
              {
                title: 'URL Preview in Encrypted Rooms',
                description:
                  'Your homeserver is asked about each link to build its card, so it learns which links are sent.',
                toggle: 'encUrlPreview',
              },
              {
                title: 'Use Previews Sent with Messages',
                description:
                  'Some apps attach their own preview of each link to the message (MSC4095). The card is then built from that, without asking your homeserver about the link. Special embeds such as YouTube or X still take over their links.',
                toggle: 'readBundledUrlPreviews',
              },
              {
                title: 'Only Sent Previews in Encrypted Rooms',
                description:
                  'In encrypted rooms, show a card only when the sender attached its preview. Links from encrypted messages are then never sent to your homeserver to be previewed.',
                toggle: 'encUrlPreviewBundledOnly',
                needs: [
                  {
                    setting: 'encUrlPreview',
                    is: true,
                    reason: 'Needs URL Preview in Encrypted Rooms.',
                  },
                  {
                    setting: 'readBundledUrlPreviews',
                    is: true,
                    reason: 'Needs Use Previews Sent with Messages.',
                  },
                ],
              },
              {
                title: 'Client-Side Link Previews (Fallback)',
                description:
                  "When your homeserver can't generate a link preview, fetch the page directly from this app to build the card. Helps sites that block your homeserver's preview fetcher. Requests are guarded against private/internal addresses.",
                toggle: 'clientPreviewFallback',
                platform: SettingPlatform.Desktop,
              },
            ],
          },
          {
            title: 'Embeds',
            items: [
              {
                title: 'Use vxtwitter for Twitter/X',
                description:
                  'Fetch Twitter/X media client-side via vxtwitter API for full video and image embeds. Sends the link and your IP address to that third-party service.',
                toggle: 'useVxTwitter',
              },
              {
                title: 'Bluesky Post Embeds',
                description:
                  'Fetch Bluesky posts client-side to show full embeds. Sends the link and your IP address to public.api.bsky.app, and lets the sender of a link see when you view it.',
                toggle: 'useBlueskyEmbeds',
              },
              {
                title: 'Reddit Post Embeds',
                description: () => (isTauri() ? REDDIT_IN_APP : REDDIT_IN_BROWSER),
                toggle: 'useRedditEmbeds',
              },
              {
                title: 'Hacker News Post Embeds',
                description:
                  'Build Hacker News cards from the Hacker News API, which serves no link preview of its own. Sends the item number and your IP address to hacker-news.firebaseio.com, and lets the sender of a link see when you view it.',
                toggle: 'useHackerNewsEmbeds',
              },
              {
                title: 'Rule34 Post Embeds',
                description:
                  "Show a linked rule34.xxx post's own image, GIF or video inline instead of the site's link card. Sends the post number and your IP address to api.rule34.xxx, and lets the sender of a link see when you view it. Requests carry this app's shared API key — rule34 has no keyless API.",
                toggle: 'useRule34Embeds',
              },
              {
                title: 'Use soundcloak for SoundCloud',
                description:
                  'Rewrite SoundCloud URLs through sc1.maid.zone for streamable embeds. Sends the link and your IP address to that third-party service.',
                toggle: 'useSoundcloak',
              },
              {
                title: 'Use Piped for YouTube',
                description:
                  'Replace YouTube embeds with a Piped instance for privacy-friendly playback.',
                toggle: 'usePiped',
              },
              {
                title: 'Piped Instance',
                description:
                  'Which Piped instance to embed from. Auto probes the list and uses the first that responds; http instances only load in the desktop app (the web app blocks them as mixed content).',
                control: SettingControl.PipedInstance,
                needs: [{ setting: 'usePiped', is: true, reason: 'Needs Use Piped for YouTube.' }],
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.EmojisStickers,
        name: 'Emojis & Stickers',
        hint: 'Packs, GIFs, mashups',
        sections: [
          {
            items: [
              {
                block: SettingBlock.EmojiPacks,
                covers: ['Default Pack', 'Favorite Packs', 'Import From Telegram'],
              },
            ],
          },
          {
            title: 'Emoji Board',
            items: [
              {
                title: 'Collapsible Emoji Groups',
                description:
                  "Emoji and sticker group headings show the group's icon, and clicking one collapses or expands the group.",
                toggle: 'collapsibleEmojiGroups',
              },
              {
                title: 'GIF Picker',
                description:
                  'Add a GIF tab to the emoji board. Searches are sent to the provider below, which sees your IP and your query.',
                toggle: 'gifPicker',
              },
              {
                title: 'GIF Provider',
                description:
                  'Tenor and Giphy are offered when this deployment has an API key for them.',
                control: SettingControl.GifProvider,
                needs: [{ setting: 'gifPicker', is: true, reason: 'Needs GIF Picker.' }],
              },
              {
                title: 'Emoji Mashup',
                description:
                  "Add a Mashup tab to the emoji board: Google's Emoji Kitchen, 147,000 hand-drawn combinations of 619 emoji. Thumbnails load from gstatic.com, which sees your IP and which emoji you browse.",
                toggle: 'emojiMashup',
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.VoiceCalls,
        name: 'Voice & Calls',
        hint: 'Microphone, speaker, camera',
        sections: [
          {
            items: [
              {
                block: SettingBlock.Audio,
                covers: [
                  'Microphone Access',
                  'Input Device',
                  'Echo Cancellation',
                  'Noise Suppression',
                  'Automatic Gain Control',
                  'Output Device',
                  'Camera',
                ],
              },
            ],
          },
          {
            title: 'During a Call',
            items: [
              {
                title: 'Redesigned Call Controls',
                description:
                  'Grouped call buttons with invite and full screen, a black call background, a header that names who is sharing their screen, and controls that fade after a few idle seconds.',
                toggle: 'callControlsRedesign',
              },
              {
                title: 'Keep Chat Open in DM Calls',
                description:
                  'In a direct message, show the call above the conversation with a draggable divider instead of replacing it.',
                toggle: 'dmCallSplit',
              },
              {
                title: 'Full Screen in Window',
                description:
                  "A call's Full Screen fills the app window instead of the whole screen.",
                toggle: 'callWindowedFullscreen',
              },
              {
                title: 'Voice Panel in Room List',
                description:
                  'Show the current call at the bottom of the room list, with its controls, instead of in a bar under the window. Call rooms with people in them turn green.',
                toggle: 'callVoicePanel',
              },
              {
                title: 'Call Activity in Room List',
                description:
                  'In the call you have joined, ring the avatar of whoever is speaking and tag screen sharers LIVE in the room list.',
                toggle: 'callNavActivity',
              },
            ],
          },
        ],
      },
      {
        id: SettingsPages.Search,
        name: 'Search',
        hint: 'Operators, encrypted room index',
        sections: [
          {
            title: 'Message Search',
            items: [
              {
                title: 'Search Operators',
                description:
                  'Narrow message search with from:name, in:room, mentions:name, has:link/image/video/audio/file, before:, after: and during: (YYYY-MM-DD, today, yesterday), and pinned:true.',
                toggle: 'searchOperators',
              },
            ],
          },
          {
            items: [
              {
                block: SettingBlock.SearchIndex,
                covers: ['Search Index for Encrypted Rooms', 'Match Text By', 'Reading Speed'],
                platform: SettingPlatform.Desktop,
              },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Advanced',
    pages: [
      {
        id: SettingsPages.Keybinds,
        name: 'Keybinds',
        hint: 'Shortcuts',
        platform: SettingPlatform.NotPhone,
        ownPage: true,
        covers: ['Show or Hide Prinny'],
      },
      {
        id: SettingsPages.CustomCss,
        name: 'Custom CSS',
        hint: 'Your own stylesheet and snippets',
        sections: [
          { items: [{ block: SettingBlock.CustomCss, covers: ['Full Stylesheet', 'Snippets'] }] },
        ],
      },
      {
        id: SettingsPages.DesktopApp,
        name: 'Desktop App',
        hint: 'Tray, start at login',
        platform: SettingPlatform.Desktop,
        sections: [
          {
            items: [
              {
                title: 'Minimize to Tray',
                description: 'When closing the window, hide to system tray instead of quitting.',
                toggle: 'minimizeToTray',
              },
              { block: SettingBlock.Autostart, covers: ['Start at Login'] },
            ],
          },
        ],
      },
      {
        id: SettingsPages.DeveloperTools,
        name: 'Developer Tools',
        hint: 'Hidden events, account data',
        ownPage: true,
        covers: [
          'Enable Developer Tools',
          'Show Hidden Events',
          'Access Token',
          'Account Data',
          'Probe Capture Support',
          'Probe Screen Capture',
          'Probe File Download',
        ],
      },
      {
        id: SettingsPages.About,
        name: 'About',
        hint: 'Version, updates, credits',
        ownPage: true,
        covers: ['Clear Cache & Reload', 'Check for Updates', 'Diagnostics Report'],
      },
    ],
  },
];

export const SETTINGS_PAGES: SettingsPageDef[] = SETTINGS_MENU.flatMap((group) => group.pages);

/** What is true of this device, as far as the menu cares. */
export type SettingsDevice = { desktop: boolean; android: boolean; phone: boolean };

export const isHere = (
  item: { platform?: SettingPlatform },
  { desktop, android, phone }: SettingsDevice,
): boolean => {
  switch (item.platform) {
    case SettingPlatform.Desktop:
      return desktop;
    case SettingPlatform.Android:
      return android;
    case SettingPlatform.NotPhone:
      return !phone;
    default:
      return true;
  }
};

export type SettingHit = { title: string; page: SettingsPageDef; section?: string };

/** Every setting on this device whose title, text or place holds all the words typed. */
export const searchSettings = (query: string, device: SettingsDevice): SettingHit[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const hits: SettingHit[] = [];
  const consider = (title: string, text: string, page: SettingsPageDef, section?: string) => {
    const haystack = `${title} ${text} ${page.name} ${section ?? ''}`.toLowerCase();
    if (words.every((word) => haystack.includes(word))) {
      hits.push({ title, page, section });
    }
  };

  SETTINGS_PAGES.filter((page) => isHere(page, device)).forEach((page) => {
    page.covers?.forEach((title) => consider(title, '', page));
    page.sections?.forEach(({ title: section, items }) =>
      items.forEach((item) => {
        if ('link' in item || !isHere(item, device)) {
          return;
        }
        if ('block' in item) {
          item.covers.forEach((title) => consider(title, '', page, section));
          return;
        }
        const { description = '' } = item;
        const text = typeof description === 'function' ? description() : description;
        consider(item.title, text, page, section);
      }),
    );
  });

  // A match in the title is what someone was looking for; one in the text is a guess.
  const inTitle = (hit: SettingHit) =>
    words.every((word) => hit.title.toLowerCase().includes(word)) ? 0 : 1;
  return hits.sort((a, b) => inTitle(a) - inTitle(b));
};
