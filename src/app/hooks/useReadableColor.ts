import { useCallback } from 'react';
import { accessibleColor } from '../plugins/color';
import { extraThemeGround } from '../themes/extra/registry';
import { settingsAtom } from '../state/settings';
import { useSetting } from '../state/hooks/settings';
import { useActiveTheme } from './useTheme';

export type ReadableColor = (color: string) => string;

/**
 * Maps a text colour someone else chose to one the active theme can show (the same adjustment role
 * colours get); the colour as sent while the setting is off.
 */
export const useReadableColor = (): ReadableColor => {
  const [readableColors] = useSetting(settingsAtom, 'readableColors');
  const { kind, id } = useActiveTheme();

  return useCallback(
    (color) => (readableColors ? accessibleColor(kind, color, extraThemeGround(id)) : color),
    [readableColors, kind, id],
  );
};
