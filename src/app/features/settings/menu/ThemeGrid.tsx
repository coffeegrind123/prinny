import { KeyboardEvent, useRef } from 'react';
import { Box, Text } from 'folds';
import { LightTheme, useThemeNames, useThemes } from '../../../hooks/useTheme';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import { prinnyPalettes } from '../../../design/prinny/themes';
import * as css from './ThemeGrid.css';

/** Every theme as a small picture of itself, instead of a list of names. */
export function ThemeGrid({ disabled }: { disabled?: boolean }) {
  const themes = useThemes();
  const themeNames = useThemeNames();
  const [themeId, setThemeId] = useSetting(settingsAtom, 'themeId');
  const selected = themes.find((theme) => theme.id === themeId) ?? LightTheme;
  const gridRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[evt.key];
    if (step === undefined) {
      return;
    }
    evt.preventDefault();

    const index = themes.indexOf(selected);
    const nextIndex = (index + step + themes.length) % themes.length;
    setThemeId(themes[nextIndex].id);
    gridRef.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[nextIndex]?.focus();
  };

  return (
    <Box
      ref={gridRef}
      className={css.ThemeGrid}
      role="radiogroup"
      aria-label="Theme"
      onKeyDown={handleKeyDown}
    >
      {themes.map((theme) => {
        const palette = prinnyPalettes[theme.id];
        const checked = theme === selected;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            className={css.ThemeCard}
            onClick={() => setThemeId(theme.id)}
          >
            {palette && (
              <span className={css.ThemeSwatch} style={{ backgroundColor: palette.bg0 }}>
                <span className={css.ThemeSwatchPage} style={{ backgroundColor: palette.bg1 }}>
                  <span
                    className={css.ThemeSwatchAccent}
                    style={{ backgroundColor: palette.accent }}
                  />
                </span>
              </span>
            )}
            <Text as="span" size="T200">
              {themeNames[theme.id] ?? theme.id}
            </Text>
          </button>
        );
      })}
    </Box>
  );
}
