import { describe, expect, it } from 'vitest';
import { deriveColorData } from './derive';

const palette = (fg: string) => ({
  bg0: '#101010',
  bg1: '#181818',
  accent: '#5b8def',
  green: '#3fa34d',
  yellow: '#d9a400',
  red: '#d9534f',
  fg,
});

describe('deriveColorData', () => {
  it('starts the secondary ramp at the readable base text colour, not a dim fg', () => {
    const colors = deriveColorData(palette('#303030'));
    expect(colors.Secondary.Main).toBe(colors.Background.OnContainer);
  });

  it('leaves a palette whose fg is already readable as it was', () => {
    const colors = deriveColorData(palette('#e0e0e0'));
    expect(colors.Secondary.Main).toBe('#e0e0e0');
  });
});
