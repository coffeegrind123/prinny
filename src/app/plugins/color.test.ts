import { describe, expect, it, vi } from 'vitest';
import { contrast } from 'chroma-js';
import { accessibleColor } from './color';
import { ThemeKind } from '../hooks/useTheme';

// The themes themselves are stylesheets, which do not load here.
vi.mock('../hooks/useTheme', () => ({ ThemeKind: { Light: 'light', Dark: 'dark' } }));

const COLORS = ['#955dff', '#0000ff', '#ff0000', '#000000', '#ffffff', '#ffff00', '#00aa55'];

describe('accessibleColor', () => {
  it.each([
    [ThemeKind.Dark, '#333333'],
    [ThemeKind.Light, '#dedede'],
  ])('reaches 4.5 on a %s theme for every colour', (kind, ground) => {
    COLORS.forEach((color) =>
      expect(contrast(accessibleColor(kind, color), ground), color).toBeGreaterThanOrEqual(4.5),
    );
  });

  it('leaves a colour that can be read, and one it does not know', () => {
    expect(accessibleColor(ThemeKind.Dark, '#ffd700')).toBe('#ffd700');
    expect(accessibleColor(ThemeKind.Dark, 'no colour')).toBe('no colour');
  });
});
