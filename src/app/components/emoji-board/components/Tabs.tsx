import { CSSProperties } from 'react';
import { Badge, Box, Text } from 'folds';
import { EmojiBoardTab } from '../types';
import { Design } from '../../../design/scope';
import { useDesign } from '../../../design/useDesign';
import { SegmentedPicker } from '../../segmented-picker';

const styles: CSSProperties = {
  cursor: 'pointer',
};

const TAB_LABEL: Record<EmojiBoardTab, string> = {
  [EmojiBoardTab.Sticker]: 'Sticker',
  [EmojiBoardTab.Emoji]: 'Emoji',
  [EmojiBoardTab.Gif]: 'GIF',
  [EmojiBoardTab.Mashup]: 'Mashup',
};

export function EmojiBoardTabs({
  tab,
  tabs,
  onTabChange,
}: {
  tab: EmojiBoardTab;
  /**
   * Which tabs this board offers, in the order they appear. The board decides
   * — a reaction picker has no use for stickers or GIFs, and both the GIF and
   * Mashup tabs are settings-gated — so the strip renders what it is given
   * rather than working it out again.
   */
  tabs: EmojiBoardTab[];
  onTabChange: (tab: EmojiBoardTab) => void;
}) {
  if (useDesign() === Design.Prinny) {
    // Emoji leads here: it is what the board is opened for.
    const ordered = [...tabs].sort(
      (a, b) => Number(b === EmojiBoardTab.Emoji) - Number(a === EmojiBoardTab.Emoji),
    );
    return (
      <SegmentedPicker
        label="Emoji, stickers and GIFs"
        options={ordered.map((value) => ({ value, name: TAB_LABEL[value] }))}
        value={tab}
        onChange={onTabChange}
      />
    );
  }

  return (
    <Box gap="100">
      {tabs.map((boardTab) => (
        <Badge
          key={boardTab}
          style={styles}
          as="button"
          variant="Secondary"
          fill={tab === boardTab ? 'Solid' : 'None'}
          size="500"
          onClick={() => onTabChange(boardTab)}
        >
          <Text as="span" size="L400">
            {TAB_LABEL[boardTab]}
          </Text>
        </Badge>
      ))}
    </Box>
  );
}
