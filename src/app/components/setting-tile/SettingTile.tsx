import { ReactNode } from 'react';
import { Box, Text } from 'folds';
import { BreakWord } from '../../styles/Text.css';

type SettingTileProps = {
  title?: ReactNode;
  description?: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  children?: ReactNode;
};
/** A switch beside a title is named by it. Most callers pass a bare Switch. */
const nameSwitch = (title: ReactNode) => (row: HTMLElement | null) => {
  if (!row || typeof title !== 'string') return;
  row
    .querySelectorAll('[role=switch]:not([aria-label]):not([aria-labelledby])')
    .forEach((control) => control.setAttribute('aria-label', title));
};

export function SettingTile({ title, description, before, after, children }: SettingTileProps) {
  return (
    // `data-setting` is how the settings search finds the row it leads to.
    <Box alignItems="Center" gap="300" data-setting={typeof title === 'string' ? title : undefined}>
      {before && <Box shrink="No">{before}</Box>}
      <Box grow="Yes" direction="Column" gap="100">
        {/* div, not p: titles and descriptions may hold blocks, and a p cannot contain those. */}
        {title && (
          <Text as="div" className={BreakWord} size="T300">
            {title}
          </Text>
        )}
        {description && (
          <Text as="div" className={BreakWord} size="T200" priority="300">
            {description}
          </Text>
        )}
        {children}
      </Box>
      {after && (
        <Box shrink="No" ref={nameSwitch(title)}>
          {after}
        </Box>
      )}
    </Box>
  );
}
