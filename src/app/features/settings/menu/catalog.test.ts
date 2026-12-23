import { describe, expect, it, vi } from 'vitest';
import {
  SETTINGS_PAGES,
  SettingEntry,
  SettingPlatform,
  SettingsDevice,
  isHere,
  searchSettings,
} from './catalog';

// Node has neither: state/settings reads storage as it loads, and some texts
// name the platform's own modifier key.
vi.stubGlobal('window', { navigator: { userAgent: 'Linux' } });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
const { getSettings } = await import('../../../state/settings');

const COMPUTER: SettingsDevice = { desktop: true, android: false, phone: false };
const BROWSER: SettingsDevice = { desktop: false, android: false, phone: false };
const PHONE: SettingsDevice = { desktop: false, android: true, phone: true };

const items = SETTINGS_PAGES.flatMap((page) =>
  (page.sections ?? []).flatMap((section) => section.items.map((item) => ({ page, item }))),
);
const entries = items.flatMap(({ item }) => ('title' in item ? [item as SettingEntry] : []));
const covered = [
  ...SETTINGS_PAGES.flatMap((page) => page.covers ?? []),
  ...items.flatMap(({ item }) => ('block' in item ? item.covers : [])),
];

/**
 * Stored values with no row in the catalogue, and where they are set instead.
 * A new setting fails the test below until it has a row or a line here.
 */
const SET_ELSEWHERE: Record<string, string> = {
  uiDesign: 'control: Design',
  themeId: 'control: Theme',
  lightThemeId: 'control: Light Theme',
  darkThemeId: 'control: Dark Theme',
  pageZoom: 'control: Page Zoom',
  messageLayout: 'control: Message Layout',
  messageSpacing: 'control: Message Spacing',
  linkPreviewGrouping: 'control: Group Link Previews',
  readReceiptStyle: 'control: Read Receipt Style',
  pipedInstance: 'control: Piped Instance',
  mediaAutoEmbedHosts: 'control: Inline Video Hosts',
  autoJoinSpaceRooms: 'control: Auto Join Space Rooms',
  defaultInboxTab: 'control: Default Inbox Tab',
  gifProvider: 'control: GIF Provider',
  dateFormatString: 'block: Date Format',
  showNotifications: 'block: System notifications',
  isNotificationSounds: 'block: System notifications',
  soundPack: 'block: System notifications',
  notificationContentMode: 'block: System notifications',
  audioInputId: 'block: Audio',
  audioOutputId: 'block: Audio',
  videoInputId: 'block: Audio',
  echoCancellation: 'block: Audio',
  noiseSuppression: 'block: Audio',
  autoGainControl: 'block: Audio',
  spellchecker: 'block: Spelling',
  spellcheckDialect: 'block: Spelling',
  spellcheckGrammar: 'block: Spelling',
  spellcheckDictionary: 'block: Spelling',
  encryptedSearchIndex: 'block: Search index',
  eventIndexTokenizer: 'block: Search index',
  eventIndexCrawlDelay: 'block: Search index',
  publishRichPresence: 'block: Rich presence',
  appPresencePolicy: 'block: Rich presence',
  appPresenceApps: 'block: Rich presence',
  policyLists: 'block: Policy lists',
  telegramBotToken: 'block: Emoji packs',
  onlySignedDevices: 'page: Devices',
  askBeforeBackupRestore: 'page: Devices',
  verifyAfterSignIn: 'page: Devices',
  developerTools: 'page: Developer Tools',
  showHiddenEvents: 'page: Developer Tools',
  keybinds: 'page: Keybinds',
  toggleWindowShortcut: 'page: Keybinds',
  editorToolbar: 'composer: Formatting button',
  unreadDirectsOnly: 'direct messages: list menu',
  unreadRoomsOnly: 'home: list menu',
  isPeopleDrawer: 'room header: Members',
  memberSortFilterIndex: 'member list: sort',
  emojiSkinTone: 'emoji board: skin tone',
  paneSizes: 'dragging the column edges',
  appPresenceSalt: 'internal: names apps without revealing them',
};

describe('the settings catalogue', () => {
  it('gives every stored setting one home', () => {
    const toggles = entries.flatMap(({ toggle }) => (toggle ? [toggle as string] : []));
    expect(new Set(toggles).size).toBe(toggles.length);
    expect(toggles.filter((key) => key in SET_ELSEWHERE)).toEqual([]);

    const homeless = Object.keys(getSettings()).filter(
      (key) => !toggles.includes(key) && !(key in SET_ELSEWHERE),
    );
    expect(homeless).toEqual([]);
  });

  it('never uses a title twice', () => {
    const titles = [...entries.map(({ title }) => title), ...covered];
    expect(titles.filter((title, i) => titles.indexOf(title) !== i)).toEqual([]);
  });

  it('gives every row something to operate', () => {
    entries.forEach((entry) => {
      expect(!!entry.toggle !== !!entry.control, entry.title).toBe(true);
    });
  });

  it('names a dependency by the title the menu shows, on every device that has the row', () => {
    entries.forEach((entry) => {
      entry.needs?.forEach(({ setting, is, reason }) => {
        const named = entries.find(({ toggle }) => toggle === setting);
        if (is === true) {
          expect(reason, entry.title).toBe(`Needs ${named?.title}.`);
        }
        if (named?.platform) {
          expect(entry.platform, entry.title).toBe(named.platform);
        }
      });
    });
  });
});

describe('searchSettings', () => {
  const titles = (query: string, device: SettingsDevice) =>
    searchSettings(query, device).map(({ title }) => title);

  it('finds a setting by its title, its text and its page, title first', () => {
    expect(titles('piped', BROWSER)[0]).toMatch(/Piped/);
    expect(titles('gstatic', BROWSER)).toEqual(['Emoji Mashup']);
    expect(titles('echo voice', BROWSER)).toEqual(['Echo Cancellation']);
  });

  it('finds nothing for nothing', () => {
    expect(titles('', BROWSER)).toEqual([]);
    expect(titles('   ', BROWSER)).toEqual([]);
    expect(titles('zzzz', BROWSER)).toEqual([]);
  });

  it('offers only what this device has', () => {
    expect(titles('tray', COMPUTER)).toContain('Minimize to Tray');
    expect(titles('tray', BROWSER)).not.toContain('Minimize to Tray');
    expect(titles('tray', PHONE)).not.toContain('Minimize to Tray');
    expect(titles('background notifications', PHONE)).toHaveLength(1);
    expect(titles('background notifications', COMPUTER)).toHaveLength(0);
  });
});

describe('isHere', () => {
  it('keeps shortcuts off phones and everything unmarked everywhere', () => {
    expect(isHere({ platform: SettingPlatform.NotPhone }, PHONE)).toBe(false);
    expect(isHere({ platform: SettingPlatform.NotPhone }, BROWSER)).toBe(true);
    expect(isHere({}, PHONE)).toBe(true);
  });
});
