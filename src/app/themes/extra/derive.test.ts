import { describe, expect, it } from 'vitest';
import { mix } from 'chroma-js';
import { contrastRatio, deriveColorData, QUIET_OPACITY } from './derive';
import { extraThemeRegistry } from './registry';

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

describe.each(extraThemeRegistry)('$name', ({ palette: colors }) => {
  const data = deriveColorData(colors);

  it('quiet text reads on every surface, hovered and pressed', () => {
    [data.Background, data.Surface, data.SurfaceVariant].forEach((surface) =>
      [surface.Container, surface.ContainerHover, surface.ContainerActive].forEach((ground) => {
        const quiet = mix(ground, surface.OnContainer, QUIET_OPACITY, 'rgb').hex();
        expect(contrastRatio(quiet, ground)).toBeGreaterThanOrEqual(4.5);
      }),
    );
  });

  it('a button with no fill reads', () => {
    [data.Primary, data.Success, data.Warning, data.Critical].forEach(({ Main }) =>
      expect(contrastRatio(Main, data.Surface.Container)).toBeGreaterThanOrEqual(4.5),
    );
  });
});
