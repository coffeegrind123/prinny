import { extraThemeRegistry } from '../../themes/extra/registry';
import type { PrinnyPalette } from './palette';

/**
 * The palette the design draws each theme from, by theme id. Light, Silver,
 * Dark and Butter repeat values from `colors.css.ts` and folds' light theme, which hold
 * finished colour roles and not the few colours they came from.
 */
export const prinnyPalettes: Record<string, PrinnyPalette> = {
  'light-theme': {
    bg0: '#F2F2F2',
    bg1: '#FFFFFF',
    bg2: '#F2F2F2',
    accent: '#1858D5',
    fg: '#000000',
    green: '#00844C',
    orange: '#A85400',
    red: '#C40E0E',
    light: true,
  },
  'silver-theme': {
    bg0: '#DEDEDE',
    bg1: '#EAEAEA',
    bg2: '#DEDEDE',
    accent: '#1245A8',
    fg: '#000000',
    green: '#017343',
    orange: '#864300',
    red: '#9D0F0F',
    light: true,
  },
  'dark-theme': {
    bg0: '#1A1A1A',
    bg1: '#262626',
    bg2: '#333333',
    accent: '#BDB6EC',
    onAccent: '#2C2843',
    fg: '#F2F2F2',
    green: '#85E0BA',
    orange: '#E3BA91',
    red: '#E69D9D',
  },
  'butter-theme': {
    bg0: '#1A1916',
    bg1: '#262621',
    bg2: '#33322C',
    accent: '#FFFBDE',
    onAccent: '#1A1916',
    fg: '#FFFBDE',
    green: '#85E0BA',
    orange: '#E3BA91',
    red: '#E69D9D',
  },
  'slate-theme': {
    bg0: '#121315',
    bg1: '#1A1C1E',
    bg2: '#24262A',
    accent: '#EDEEF0',
    fg: '#EDEEF0',
    green: '#6FD3A4',
    orange: '#E3BA91',
    red: '#F08A86',
  },
  'slate-light-theme': {
    bg0: '#EFF0F2',
    bg1: '#FEFEFE',
    bg2: '#F3F4F6',
    accent: '#24272B',
    fg: '#1D1F22',
    green: '#17734B',
    orange: '#A85400',
    red: '#BB2D2B',
    light: true,
  },
  ...Object.fromEntries(extraThemeRegistry.map(({ id, palette }) => [`${id}-theme`, palette])),
};
