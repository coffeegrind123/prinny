import { ReactNode, useId } from 'react';
import { Box, Text } from 'folds';
import { ControlLabelContext } from '../labelled-control';
import { BreakWord } from '../../styles/Text.css';

type SettingTileProps = {
  title?: ReactNode;
  description?: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  children?: ReactNode;
};
/** A setting or another titled row. Its title names the switch or checkbox beside it. */
export function SettingTile({ title, description, before, after, children }: SettingTileProps) {
  const titleId = useId();

  return (
    <ControlLabelContext.Provider value={title ? titleId : undefined}>
      {/* `data-setting` is how the settings search finds the row it leads to. */}
      <Box
        alignItems="Center"
        gap="300"
        data-setting={typeof title === 'string' ? title : undefined}
      >
        {before && <Box shrink="No">{before}</Box>}
        <Box grow="Yes" direction="Column" gap="100">
          {/* div, not p: titles and descriptions may hold blocks, and a p cannot contain those. */}
          {title && (
            <Text as="div" id={titleId} className={BreakWord} size="T300">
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
        {after && <Box shrink="No">{after}</Box>}
      </Box>
    </ControlLabelContext.Provider>
  );
}
