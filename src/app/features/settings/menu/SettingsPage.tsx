import { Fragment, useEffect, useRef, useState } from 'react';
import { Box, Icon, Icons, Text } from 'folds';
import { ImagePackView } from '../../../components/image-pack-view';
import type { ImagePack } from '../../../plugins/custom-emoji';
import { GlobalPacks } from '../emojis-stickers/GlobalPacks';
import { TelegramImportSetting } from '../emojis-stickers/TelegramImportSetting';
import { UserPack } from '../emojis-stickers/UserPack';
import { SettingBlock, SettingItem, SettingsPageDef, SettingsPages, isHere } from './catalog';
import { BLOCKS } from './controls';
import { SettingRow } from './SettingRow';
import { SettingsPageLayout } from './SettingsPageLayout';
import { useSettingsDevice } from './useSettingsDevice';
import * as css from './SettingRow.css';

const FOUND_FLASH_MS = 1800;
/** How long to wait for a block that loads its rows before giving up on scrolling to one. */
const FIND_TIMEOUT_MS = 3000;

/** Scroll to the setting a search named, and flash it. */
export const useFoundSetting = (found: string | undefined) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!found || !scroll) return undefined;

    let flash: number | undefined;
    const show = (): boolean => {
      const row = scroll.querySelector<HTMLElement>(`[data-setting="${CSS.escape(found)}"]`);
      if (!row) return false;
      row.scrollIntoView({ block: 'center' });
      row.classList.add(css.Found);
      flash = window.setTimeout(() => row.classList.remove(css.Found), FOUND_FLASH_MS);
      return true;
    };
    if (show()) return () => window.clearTimeout(flash);

    const observer = new MutationObserver(() => {
      if (show()) observer.disconnect();
    });
    observer.observe(scroll, { childList: true, subtree: true });
    const giveUp = window.setTimeout(() => observer.disconnect(), FIND_TIMEOUT_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(giveUp);
      window.clearTimeout(flash);
    };
  }, [found]);

  return scrollRef;
};

type SettingsPageProps = {
  page: SettingsPageDef;
  found?: string;
  onOpenPage: (page: SettingsPages) => void;
  requestClose: () => void;
};

/** A page drawn from the catalogue. */
export function SettingsPage({ page, found, onOpenPage, requestClose }: SettingsPageProps) {
  const device = useSettingsDevice();
  const scrollRef = useFoundSetting(found);
  const [imagePack, setImagePack] = useState<ImagePack>();

  if (imagePack) {
    return (
      <ImagePackView address={imagePack.address} requestClose={() => setImagePack(undefined)} />
    );
  }

  const renderItem = (item: SettingItem) => {
    if ('link' in item) {
      return (
        <button
          key={item.link}
          type="button"
          className={css.PageLink}
          onClick={() => onOpenPage(item.link)}
        >
          <Text as="span" size="T200" style={{ flexGrow: 1 }}>
            {item.text}
          </Text>
          <Icon size="100" src={Icons.ChevronRight} />
        </button>
      );
    }
    if ('block' in item) {
      if (item.block === SettingBlock.EmojiPacks) {
        return (
          <Fragment key={item.block}>
            <UserPack onViewPack={setImagePack} />
            <GlobalPacks onViewPack={setImagePack} />
            <TelegramImportSetting />
          </Fragment>
        );
      }
      const Block = BLOCKS[item.block];
      return <Block key={item.block} />;
    }
    return <SettingRow key={item.title} entry={item} />;
  };

  return (
    <SettingsPageLayout title={page.name} requestClose={requestClose} scrollRef={scrollRef}>
      {page.sections?.map(({ title, items }, index) => {
        const here = items.filter((item) => 'link' in item || isHere(item, device));
        if (here.length === 0) {
          return null;
        }
        // One row under a heading that repeats its title says the same thing twice.
        const only = here.length === 1 && 'title' in here[0] && here[0].title === title;
        return (
          <Box key={title ?? index} as="section" direction="Column" gap={title ? '100' : '700'}>
            {title && !only && (
              <Text as="h3" size="L400">
                {title}
              </Text>
            )}
            {here.map(renderItem)}
          </Box>
        );
      })}
    </SettingsPageLayout>
  );
}
