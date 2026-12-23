import {
  ChangeEventHandler,
  FormEventHandler,
  KeyboardEventHandler,
  MouseEventHandler,
  useCallback,
  useEffect,
  useState,
} from 'react';
import dayjs from 'dayjs';
import {
  Box,
  Button,
  color,
  config,
  Header,
  Icon,
  IconButton,
  Icons,
  Input,
  PopOut,
  RectCords,
  Spinner,
  Text,
  toRem,
} from 'folds';
import { Switch } from '../../../components/labelled-control';
import { Menu, MenuItem } from '../../../components/menu';
import { isKeyHotkey } from '../../../utils/is-hotkey';
import { FocusTrap } from '../../../components/focus-trap';
import { SequenceCard } from '../../../components/sequence-card';
import { OptionPicker } from '../menu/OptionPicker';
import { useAutostart } from '../../../hooks/useAutostart';
import { useSetting } from '../../../state/hooks/settings';
import {
  DateFormat,
  InboxTabId,
  LinkPreviewGrouping,
  MessageSpacing,
  settingsAtom,
} from '../../../state/settings';
import { SettingTile } from '../../../components/setting-tile';
import {
  DarkTheme,
  LightTheme,
  ThemeKind,
  useThemeNames,
  useThemes,
} from '../../../hooks/useTheme';
import { stopPropagation } from '../../../utils/keyboard';
import { PIPED_INSTANCES } from '../../../utils/piped';
import {
  GIF_PROVIDERS,
  GifProviderId,
  gifProviderKey,
  resolveGifSource,
} from '../../../utils/klipy';
import { useClientConfig } from '../../../hooks/useClientConfig';
import { useMessageSpacingItems } from '../../../hooks/useMessageSpacing';
import { useDateFormatItems } from '../../../hooks/useDateFormat';
import { SequenceCardStyle } from '../styles.css';
import { normalizeAutoEmbedHost } from '../../../utils/mediaAutoEmbed';
import { AutoJoinMode } from '../../../utils/spaceAutoJoin';
import { setAutoJoinMode, useAutoJoinPrefs } from '../../../state/autoJoin';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { errorMessage } from '../../../utils/errorMessage';

const pipedInstanceLabel = (origin: string): string => {
  if (!origin) return 'Auto (fastest reachable)';
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
};

export function SelectPipedInstance({ disabled }: { disabled?: boolean }) {
  const [pipedInstance, setPipedInstance] = useSetting(settingsAtom, 'pipedInstance');
  const [menuCords, setMenuCords] = useState<RectCords>();
  const options = ['', ...PIPED_INSTANCES];

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };
  const handleSelect = (value: string) => {
    setPipedInstance(value);
    setMenuCords(undefined);
  };

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        disabled={disabled}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">{pipedInstanceLabel(pipedInstance)}</Text>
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
              escapeDeactivates: stopPropagation,
            }}
          >
            <Menu>
              <Box
                direction="Column"
                gap="100"
                style={{ padding: config.space.S100, maxHeight: toRem(320), overflowY: 'auto' }}
              >
                {options.map((value) => (
                  <MenuItem
                    key={value || 'auto'}
                    size="300"
                    variant={value === pipedInstance ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => handleSelect(value)}
                  >
                    <Text size="T300">{pipedInstanceLabel(value)}</Text>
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

type SystemThemePickerProps = { kind: ThemeKind; disabled?: boolean };
/** Which theme System Theme uses while the system is light, or dark. */
export function SelectSystemTheme({ kind, disabled }: SystemThemePickerProps) {
  const themeNames = useThemeNames();
  const themes = useThemes().filter((theme) => theme.kind === kind);
  const light = kind === ThemeKind.Light;
  const [themeId, setThemeId] = useSetting(settingsAtom, light ? 'lightThemeId' : 'darkThemeId');
  const selected = themes.find((theme) => theme.id === themeId) ?? (light ? LightTheme : DarkTheme);

  return (
    <OptionPicker
      label={light ? 'Light Theme' : 'Dark Theme'}
      options={themes.map(({ id }) => ({ value: id, name: themeNames[id] ?? id }))}
      value={selected.id}
      onChange={setThemeId}
      disabled={disabled}
    />
  );
}

export function PageZoomInput() {
  const [pageZoom, setPageZoom] = useSetting(settingsAtom, 'pageZoom');
  const [currentZoom, setCurrentZoom] = useState(`${pageZoom}`);

  const handleZoomChange: ChangeEventHandler<HTMLInputElement> = (evt) => {
    setCurrentZoom(evt.target.value);
  };

  const handleZoomEnter: KeyboardEventHandler<HTMLInputElement> = (evt) => {
    if (isKeyHotkey('escape', evt)) {
      evt.stopPropagation();
      setCurrentZoom(pageZoom.toString());
    }
    if (
      isKeyHotkey('enter', evt) &&
      'value' in evt.target &&
      typeof evt.target.value === 'string'
    ) {
      const newZoom = parseInt(evt.target.value, 10);
      if (Number.isNaN(newZoom)) return;
      const safeZoom = Math.max(Math.min(newZoom, 150), 75);
      setPageZoom(safeZoom);
      setCurrentZoom(safeZoom.toString());
    }
  };

  return (
    <Input
      style={{ width: toRem(100) }}
      variant={pageZoom === parseInt(currentZoom, 10) ? 'Secondary' : 'Success'}
      size="300"
      radii="300"
      type="number"
      aria-label="Page Zoom, percent"
      min="75"
      max="150"
      value={currentZoom}
      onChange={handleZoomChange}
      onKeyDown={handleZoomEnter}
      after={<Text size="T300">%</Text>}
      outlined
    />
  );
}

type DateHintProps = {
  hasChanges: boolean;
  handleReset: () => void;
};
function DateHint({ hasChanges, handleReset }: DateHintProps) {
  const [anchor, setAnchor] = useState<RectCords>();
  const categoryPadding = { padding: config.space.S200, paddingTop: 0 };

  const handleOpenMenu: MouseEventHandler<HTMLElement> = (evt) => {
    setAnchor(evt.currentTarget.getBoundingClientRect());
  };
  return (
    <PopOut
      anchor={anchor}
      position="Top"
      align="End"
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: () => setAnchor(undefined),
            clickOutsideDeactivates: true,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu style={{ maxHeight: '85vh', overflowY: 'auto' }}>
            <Header size="300" style={{ padding: `0 ${config.space.S200}` }}>
              <Text size="L400">Formatting</Text>
            </Header>

            <Box direction="Column">
              <Box style={categoryPadding} direction="Column">
                <Header size="300">
                  <Text size="L400">Year</Text>
                </Header>
                <Box direction="Column" tabIndex={0} gap="100">
                  <Text size="T300">
                    YY
                    <Text as="span" size="Inherit" priority="300">
                      {': '}
                      Two-digit year
                    </Text>{' '}
                  </Text>
                  <Text size="T300">
                    YYYY
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Four-digit year
                    </Text>
                  </Text>
                </Box>
              </Box>

              <Box style={categoryPadding} direction="Column">
                <Header size="300">
                  <Text size="L400">Month</Text>
                </Header>
                <Box direction="Column" tabIndex={0} gap="100">
                  <Text size="T300">
                    M
                    <Text as="span" size="Inherit" priority="300">
                      {': '}The month
                    </Text>
                  </Text>
                  <Text size="T300">
                    MM
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Two-digit month
                    </Text>{' '}
                  </Text>
                  <Text size="T300">
                    MMM
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Short month name
                    </Text>
                  </Text>
                  <Text size="T300">
                    MMMM
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Full month name
                    </Text>
                  </Text>
                </Box>
              </Box>

              <Box style={categoryPadding} direction="Column">
                <Header size="300">
                  <Text size="L400">Day of the Month</Text>
                </Header>
                <Box direction="Column" tabIndex={0} gap="100">
                  <Text size="T300">
                    D
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Day of the month
                    </Text>
                  </Text>
                  <Text size="T300">
                    DD
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Two-digit day of the month
                    </Text>
                  </Text>
                </Box>
              </Box>
              <Box style={categoryPadding} direction="Column">
                <Header size="300">
                  <Text size="L400">Day of the Week</Text>
                </Header>
                <Box direction="Column" tabIndex={0} gap="100">
                  <Text size="T300">
                    d
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Day of the week (Sunday = 0)
                    </Text>
                  </Text>
                  <Text size="T300">
                    dd
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Two-letter day name
                    </Text>
                  </Text>
                  <Text size="T300">
                    ddd
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Short day name
                    </Text>
                  </Text>
                  <Text size="T300">
                    dddd
                    <Text as="span" size="Inherit" priority="300">
                      {': '}Full day name
                    </Text>
                  </Text>
                </Box>
              </Box>
            </Box>
          </Menu>
        </FocusTrap>
      }
    >
      {hasChanges ? (
        <IconButton
          tabIndex={-1}
          onClick={handleReset}
          type="reset"
          variant="Secondary"
          size="300"
          radii="300"
          aria-label="Close"
        >
          <Icon src={Icons.Cross} size="100" />
        </IconButton>
      ) : (
        <IconButton
          aria-label="Date format help"
          tabIndex={-1}
          onClick={handleOpenMenu}
          type="button"
          variant="Secondary"
          size="300"
          radii="300"
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          aria-pressed={!!anchor}
        >
          <Icon style={{ opacity: config.opacity.P300 }} size="100" src={Icons.Info} />
        </IconButton>
      )}
    </PopOut>
  );
}

type CustomDateFormatProps = {
  value: string;
  onChange: (format: string) => void;
};
function CustomDateFormat({ value, onChange }: CustomDateFormatProps) {
  const [dateFormatCustom, setDateFormatCustom] = useState(value);

  useEffect(() => {
    setDateFormatCustom(value);
  }, [value]);

  const handleChange: ChangeEventHandler<HTMLInputElement> = (evt) => {
    const format = evt.currentTarget.value;
    setDateFormatCustom(format);
  };

  const handleReset = () => {
    setDateFormatCustom(value);
  };

  const handleSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();

    const target = evt.target as HTMLFormElement | undefined;
    const customDateFormatInput = target?.customDateFormatInput as HTMLInputElement | undefined;
    const format = customDateFormatInput?.value;
    if (!format) return;

    onChange(format);
  };

  const hasChanges = dateFormatCustom !== value;
  return (
    <SettingTile>
      <Box as="form" onSubmit={handleSubmit} gap="200">
        <Box grow="Yes" direction="Column">
          <Input
            aria-label="Custom date format"
            required
            name="customDateFormatInput"
            value={dateFormatCustom}
            onChange={handleChange}
            maxLength={16}
            autoComplete="off"
            variant="Secondary"
            radii="300"
            style={{ paddingRight: config.space.S200 }}
            after={<DateHint hasChanges={hasChanges} handleReset={handleReset} />}
          />
        </Box>
        <Button
          size="400"
          variant={hasChanges ? 'Success' : 'Secondary'}
          fill={hasChanges ? 'Solid' : 'Soft'}
          outlined
          radii="300"
          disabled={!hasChanges}
          type="submit"
        >
          <Text size="B400">Save</Text>
        </Button>
      </Box>
    </SettingTile>
  );
}

const INBOX_TAB_ITEMS: { id: InboxTabId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'invites', label: 'Invites' },
];

export function SelectDefaultInboxTab() {
  const [defaultInboxTab, setDefaultInboxTab] = useSetting(settingsAtom, 'defaultInboxTab');
  const [menuCords, setMenuCords] = useState<RectCords>();

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  const handleSelect = (tab: InboxTabId) => {
    setDefaultInboxTab(tab);
    setMenuCords(undefined);
  };

  const current = INBOX_TAB_ITEMS.find((item) => item.id === defaultInboxTab) ?? INBOX_TAB_ITEMS[0];

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">{current.label}</Text>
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
                {INBOX_TAB_ITEMS.map((item) => (
                  <MenuItem
                    key={item.id}
                    size="300"
                    variant={defaultInboxTab === item.id ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => handleSelect(item.id)}
                  >
                    <Text size="T300">{item.label}</Text>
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

const AUTO_JOIN_ITEMS: { mode: AutoJoinMode; label: string }[] = [
  { mode: AutoJoinMode.Off, label: 'Off' },
  { mode: AutoJoinMode.Requested, label: 'Spaces that ask' },
  { mode: AutoJoinMode.All, label: 'All spaces' },
];

export function SelectAutoJoinMode() {
  const mx = useMatrixClient();
  const prefs = useAutoJoinPrefs();
  const [menuCords, setMenuCords] = useState<RectCords>();
  const [saveState, save] = useAsyncCallback(
    useCallback((mode: AutoJoinMode) => setAutoJoinMode(mx, mode), [mx]),
  );

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  const handleSelect = (mode: AutoJoinMode) => {
    setMenuCords(undefined);
    if (mode !== prefs.mode) {
      save(mode);
    }
  };

  const current = AUTO_JOIN_ITEMS.find((item) => item.mode === prefs.mode) ?? AUTO_JOIN_ITEMS[0];
  const saving = saveState.status === AsyncStatus.Loading;

  return (
    <Box direction="Column" alignItems="End" gap="100">
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        disabled={saving}
        before={saving && <Spinner size="100" variant="Secondary" />}
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">{current.label}</Text>
      </Button>
      {saveState.status === AsyncStatus.Error && (
        <Text size="T200" style={{ color: color.Critical.Main }}>
          {errorMessage(saveState.error)}
        </Text>
      )}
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
                {AUTO_JOIN_ITEMS.map((item) => (
                  <MenuItem
                    key={item.mode}
                    size="300"
                    variant={prefs.mode === item.mode ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => handleSelect(item.mode)}
                  >
                    <Text size="T300">{item.label}</Text>
                  </MenuItem>
                ))}
              </Box>
            </Menu>
          </FocusTrap>
        }
      />
    </Box>
  );
}

export function SelectGifProvider({ disabled }: { disabled?: boolean }) {
  const [gifProvider, setGifProvider] = useSetting(settingsAtom, 'gifProvider');
  const { gifApiKeys } = useClientConfig();
  const [menuCords, setMenuCords] = useState<RectCords>();

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  const handleSelect = (id: GifProviderId) => {
    setGifProvider(id);
    setMenuCords(undefined);
  };

  // What the picker really uses: a provider without a key falls back to Klipy.
  const active = resolveGifSource(gifProvider, gifApiKeys).id;
  const current = GIF_PROVIDERS.find((item) => item.id === active) ?? GIF_PROVIDERS[0];

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        disabled={disabled}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">{current.label}</Text>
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
                {GIF_PROVIDERS.map((item) => {
                  const hasKey = !!gifProviderKey(item.id, gifApiKeys);
                  return (
                    <MenuItem
                      key={item.id}
                      size="300"
                      variant={active === item.id ? 'Primary' : 'Surface'}
                      radii="300"
                      disabled={!hasKey}
                      onClick={() => handleSelect(item.id)}
                    >
                      <Text size="T300">{hasKey ? item.label : `${item.label} (no API key)`}</Text>
                    </MenuItem>
                  );
                })}
              </Box>
            </Menu>
          </FocusTrap>
        }
      />
    </>
  );
}

type PresetDateFormatProps = {
  value: string;
  onChange: (format: string) => void;
};
function PresetDateFormat({ value, onChange }: PresetDateFormatProps) {
  const [menuCords, setMenuCords] = useState<RectCords>();
  const dateFormatItems = useDateFormatItems();

  const getDisplayDate = (format: string): string =>
    format !== '' ? dayjs().format(format) : 'Custom';

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  const handleSelect = (format: DateFormat) => {
    onChange(format);
    setMenuCords(undefined);
  };

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">
          {getDisplayDate(dateFormatItems.find((i) => i.format === value)?.format ?? value)}
        </Text>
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
                {dateFormatItems.map((item) => (
                  <MenuItem
                    key={item.format}
                    size="300"
                    variant={value === item.format ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => handleSelect(item.format)}
                  >
                    <Text size="T300">{getDisplayDate(item.format)}</Text>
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

function SelectDateFormat() {
  const [dateFormatString, setDateFormatString] = useSetting(settingsAtom, 'dateFormatString');
  const [selectedDateFormat, setSelectedDateFormat] = useState(dateFormatString);
  const customDateFormat = selectedDateFormat === '';

  const handlePresetChange = (format: string) => {
    setSelectedDateFormat(format);
    if (format !== '') {
      setDateFormatString(format);
    }
  };

  return (
    <>
      <SettingTile
        title="Date Format"
        description={customDateFormat ? dayjs().format(dateFormatString) : ''}
        after={<PresetDateFormat value={selectedDateFormat} onChange={handlePresetChange} />}
      />
      {customDateFormat && (
        <CustomDateFormat value={dateFormatString} onChange={setDateFormatString} />
      )}
    </>
  );
}

const LINK_PREVIEW_GROUPING_ITEMS = [
  { value: LinkPreviewGrouping.Off, name: 'Off' },
  { value: LinkPreviewGrouping.Message, name: 'Same Message' },
  { value: LinkPreviewGrouping.Run, name: 'Across Messages' },
];

export function SelectLinkPreviewGrouping({ disabled }: { disabled?: boolean }) {
  const [menuCords, setMenuCords] = useState<RectCords>();
  const [grouping, setGrouping] = useSetting(settingsAtom, 'linkPreviewGrouping');

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  const handleSelect = (value: LinkPreviewGrouping) => {
    setGrouping(value);
    setMenuCords(undefined);
  };

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        disabled={disabled}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">
          {LINK_PREVIEW_GROUPING_ITEMS.find((i) => i.value === grouping)?.name ?? grouping}
        </Text>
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
                {LINK_PREVIEW_GROUPING_ITEMS.map((item) => (
                  <MenuItem
                    key={item.value}
                    size="300"
                    variant={grouping === item.value ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => handleSelect(item.value)}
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

export function SelectMessageSpacing() {
  const [menuCords, setMenuCords] = useState<RectCords>();
  const [messageSpacing, setMessageSpacing] = useSetting(settingsAtom, 'messageSpacing');
  const messageSpacingItems = useMessageSpacingItems();

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuCords(evt.currentTarget.getBoundingClientRect());
  };

  const handleSelect = (layout: MessageSpacing) => {
    setMessageSpacing(layout);
    setMenuCords(undefined);
  };

  return (
    <>
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        onClick={handleMenu}
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
      >
        <Text size="T300">
          {messageSpacingItems.find((i) => i.spacing === messageSpacing)?.name ?? messageSpacing}
        </Text>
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
                {messageSpacingItems.map((item) => (
                  <MenuItem
                    key={item.spacing}
                    size="300"
                    variant={messageSpacing === item.spacing ? 'Primary' : 'Surface'}
                    radii="300"
                    onClick={() => handleSelect(item.spacing)}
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

export function DateFormatTile() {
  return (
    <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
      <SelectDateFormat />
    </SequenceCard>
  );
}

export function InlineVideoHostsInput() {
  const [autoEmbedHosts, setAutoEmbedHosts] = useSetting(settingsAtom, 'mediaAutoEmbedHosts');

  const handleChange: ChangeEventHandler<HTMLInputElement> = (evt) => {
    // Normalising here rather than at match time means a pasted URL or a stray
    // capital is stored as the hostname the comparison actually expects.
    setAutoEmbedHosts(
      evt.currentTarget.value
        .split(',')
        .map(normalizeAutoEmbedHost)
        .filter((host): host is string => host !== undefined),
    );
  };

  return (
    <Input
      variant="Background"
      radii="300"
      defaultValue={autoEmbedHosts.join(', ')}
      placeholder="example.com, files.example.org"
      aria-label="Inline Video Hosts"
      onChange={handleChange}
    />
  );
}

export function AutostartTile() {
  const autostart = useAutostart();
  if (autostart.enabled === undefined) return null;

  return (
    <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
      <SettingTile
        title="Start at Login"
        description="Launch minimized to the tray when you sign in to this computer."
        after={
          <Switch
            variant="Primary"
            value={autostart.enabled}
            disabled={autostart.busy}
            onChange={autostart.toggle}
          />
        }
      />
      {autostart.error && (
        <Text size="T200" style={{ color: color.Critical.Main }}>
          {autostart.error}
        </Text>
      )}
    </SequenceCard>
  );
}
