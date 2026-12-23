import { ComponentType } from 'react';
import { MessageLayout, settingsAtom } from '../../../state/settings';
import { useSetting } from '../../../state/hooks/settings';
import { useMessageLayoutItems } from '../../../hooks/useMessageLayout';
import { ThemeKind } from '../../../hooks/useTheme';
import { DesignSelector } from '../../../design/DesignSelector';
import { CustomCssSettings } from '../../custom-css/CustomCssSettings';
import { AudioSettings } from '../general/AudioSettings';
import { InvitePrivacy, MediaPreviewPrivacy } from '../general/PrivacySettings';
import { MessageSearchSettings } from '../general/MessageSearchSettings';
import { SpellcheckTiles } from '../general/SpellcheckSettings';
import {
  AutostartTile,
  DateFormatTile,
  InlineVideoHostsInput,
  PageZoomInput,
  SelectAutoJoinMode,
  SelectDefaultInboxTab,
  SelectGifProvider,
  SelectLinkPreviewGrouping,
  SelectMessageSpacing,
  SelectPipedInstance,
  SelectSystemTheme,
} from '../general/pickers';
import { ChangePassword } from '../account/ChangePassword';
import { ContactInformation } from '../account/ContactInfo';
import { DeactivateAccount } from '../account/DeactivateAccount';
import { IdentityServer } from '../account/IdentityServer';
import { IgnoredUserList } from '../account/IgnoredUserList';
import { MatrixId } from '../account/MatrixId';
import { PolicyLists } from '../account/PolicyLists';
import { Profile } from '../account/Profile';
import { RichPresencePublish } from '../account/RichPresencePublish';
import { AllMessagesNotifications } from '../notifications/AllMessages';
import { KeywordMessagesNotifications } from '../notifications/KeywordMessages';
import { PushDiagnostics } from '../notifications/PushDiagnostics';
import { ResetNotification } from '../notifications/ResetNotification';
import { SpecialMessagesNotifications } from '../notifications/SpecialMessages';
import { SystemNotification } from '../notifications/SystemNotification';
import { MessageLayoutPreview } from './MessageLayoutPreview';
import { SegmentedPicker } from '../../../components/segmented-picker';
import { ThemeGrid } from './ThemeGrid';
import { SettingBlock, SettingControl } from './catalog';

type ControlProps = { disabled?: boolean };

function LightThemePicker({ disabled }: ControlProps) {
  return <SelectSystemTheme kind={ThemeKind.Light} disabled={disabled} />;
}

function DarkThemePicker({ disabled }: ControlProps) {
  return <SelectSystemTheme kind={ThemeKind.Dark} disabled={disabled} />;
}

function ReadReceiptStylePicker() {
  const [readReceiptStyle, setReadReceiptStyle] = useSetting(settingsAtom, 'readReceiptStyle');
  return (
    <SegmentedPicker
      label="Read Receipt Style"
      options={[
        { value: 'cinny', name: 'Default' },
        { value: 'element', name: 'Element' },
      ]}
      value={readReceiptStyle}
      onChange={setReadReceiptStyle}
    />
  );
}

function MessageLayoutPicker() {
  const [messageLayout, setMessageLayout] = useSetting(settingsAtom, 'messageLayout');
  const items = useMessageLayoutItems();
  return (
    <>
      <SegmentedPicker
        label="Message Layout"
        options={items.map(({ layout, name }) => ({ value: `${layout}`, name }))}
        value={`${messageLayout}`}
        onChange={(value) => setMessageLayout(Number(value) as MessageLayout)}
      />
      <MessageLayoutPreview layout={messageLayout} />
    </>
  );
}

export const CONTROLS: Record<SettingControl, ComponentType<ControlProps>> = {
  [SettingControl.AutoJoinSpaceRooms]: SelectAutoJoinMode,
  [SettingControl.DarkTheme]: DarkThemePicker,
  [SettingControl.DefaultInboxTab]: SelectDefaultInboxTab,
  [SettingControl.Design]: DesignSelector,
  [SettingControl.GifProvider]: SelectGifProvider,
  [SettingControl.GroupLinkPreviews]: SelectLinkPreviewGrouping,
  [SettingControl.InlineVideoHosts]: InlineVideoHostsInput,
  [SettingControl.LightTheme]: LightThemePicker,
  [SettingControl.MessageLayout]: MessageLayoutPicker,
  [SettingControl.MessageSpacing]: SelectMessageSpacing,
  [SettingControl.PageZoom]: PageZoomInput,
  [SettingControl.PipedInstance]: SelectPipedInstance,
  [SettingControl.ReadReceiptStyle]: ReadReceiptStylePicker,
  [SettingControl.Theme]: ThemeGrid,
};

/** Emoji packs are absent: that block opens a pack in place of its page (SettingsPage). */
export const BLOCKS: Record<Exclude<SettingBlock, SettingBlock.EmojiPacks>, ComponentType> = {
  [SettingBlock.AllMessages]: AllMessagesNotifications,
  [SettingBlock.Audio]: AudioSettings,
  [SettingBlock.Autostart]: AutostartTile,
  [SettingBlock.BlockedUsers]: IgnoredUserList,
  [SettingBlock.ChangePassword]: ChangePassword,
  [SettingBlock.ContactInformation]: ContactInformation,
  [SettingBlock.CustomCss]: CustomCssSettings,
  [SettingBlock.DateFormat]: DateFormatTile,
  [SettingBlock.DeactivateAccount]: DeactivateAccount,
  [SettingBlock.IdentityServer]: IdentityServer,
  [SettingBlock.InvitePrivacy]: InvitePrivacy,
  [SettingBlock.KeywordMessages]: KeywordMessagesNotifications,
  [SettingBlock.MatrixId]: MatrixId,
  [SettingBlock.MediaPreviews]: MediaPreviewPrivacy,
  [SettingBlock.PolicyLists]: PolicyLists,
  [SettingBlock.Profile]: Profile,
  [SettingBlock.PushDiagnostics]: PushDiagnostics,
  [SettingBlock.ResetNotification]: ResetNotification,
  [SettingBlock.RichPresence]: RichPresencePublish,
  [SettingBlock.SearchIndex]: MessageSearchSettings,
  [SettingBlock.SpecialMessages]: SpecialMessagesNotifications,
  [SettingBlock.Spellcheck]: SpellcheckTiles,
  [SettingBlock.SystemNotification]: SystemNotification,
};
