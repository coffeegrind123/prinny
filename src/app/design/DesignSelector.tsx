import { KeyboardEvent, useRef } from 'react';
import { Box, Text } from 'folds';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { useActiveTheme } from '../hooks/useTheme';
import { prinnyPalettes } from './prinny/themes';
import { useDesign } from './useDesign';
import { Design } from './scope';
import * as css from './DesignSelector.css';

const DESIGNS = [
  { value: Design.Prinny, name: 'Prinny' },
  { value: Design.Classic, name: 'Prinny Classic' },
];

/** Both designs as small pictures in the current theme's colours. */
export function DesignSelector() {
  const design = useDesign();
  const [, setDesign] = useSetting(settingsAtom, 'uiDesign');
  const palette = prinnyPalettes[useActiveTheme().id];
  const groupRef = useRef<HTMLDivElement>(null);

  // Two choices, so every arrow leads to the other one.
  const handleKeyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    if (!evt.key.startsWith('Arrow')) {
      return;
    }
    evt.preventDefault();
    const other = DESIGNS.findIndex(({ value }) => value !== design);
    setDesign(DESIGNS[other].value);
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[other]?.focus();
  };

  return (
    <Box ref={groupRef} gap="200" role="radiogroup" aria-label="Design" onKeyDown={handleKeyDown}>
      {DESIGNS.map(({ value, name }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={value === design}
          tabIndex={value === design ? 0 : -1}
          className={css.DesignCard}
          onClick={() => setDesign(value)}
        >
          {palette && (
            <span className={css.DesignPicture} style={{ backgroundColor: palette.bg0 }}>
              <span
                className={value === Design.Prinny ? css.RaisedPage : css.RuledPage}
                style={{ backgroundColor: value === Design.Prinny ? palette.bg1 : undefined }}
              >
                <span className={css.PictureAccent} style={{ backgroundColor: palette.accent }} />
              </span>
            </span>
          )}
          <Text as="span" size="T200">
            {name}
          </Text>
        </button>
      ))}
    </Box>
  );
}
