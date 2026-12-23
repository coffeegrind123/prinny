import { KeyboardEvent, MouseEvent, useEffect, useRef } from 'react';
import { Box, Line, PopOut, Text, config, toRem } from 'folds';
import { Menu, MenuItem } from '../menu';
import { SpellcheckControls, SpellcheckMenuState } from '../../spellcheck/useSpellcheckField';

const MAX_FIXES = 5;

// A press must not move the focus out of the text field: on a phone that would
// close the keyboard.
const keepFocus = (evt: MouseEvent) => evt.preventDefault();

type SpellcheckMenuContentProps = { menu: SpellcheckMenuState; controls: SpellcheckControls };

function SpellcheckMenuContent({ menu, controls }: SpellcheckMenuContentProps) {
  const { issue, keyboard } = menu;
  const { closeMenu, applyFix, ignore, addToDictionary } = controls;
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (keyboard) menuRef.current?.querySelector('button')?.focus();
  }, [keyboard]);

  useEffect(() => {
    const handlePointerDown = (evt: PointerEvent) => {
      if (evt.target instanceof Node && menuRef.current?.contains(evt.target)) return;
      closeMenu();
    };
    const handleKeyDown = (evt: globalThis.KeyboardEvent) => {
      if (evt.key !== 'Escape') return;
      // Escape also cancels a reply or an edit; here it only closes the menu.
      evt.preventDefault();
      evt.stopPropagation();
      closeMenu();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', closeMenu);
    document.addEventListener('scroll', closeMenu, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', closeMenu);
      document.removeEventListener('scroll', closeMenu, true);
    };
  }, [closeMenu]);

  const handleArrows = (evt: KeyboardEvent) => {
    if (evt.key !== 'ArrowDown' && evt.key !== 'ArrowUp') return;
    evt.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll('button') ?? []);
    const at = items.findIndex((item) => item === document.activeElement);
    const step = evt.key === 'ArrowDown' ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <Menu
      ref={menuRef}
      role="menu"
      aria-label="Spelling suggestions"
      onMouseDown={keepFocus}
      onKeyDown={handleArrows}
      style={{ maxWidth: toRem(280), minWidth: toRem(180) }}
    >
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
        {!issue.spelling && (
          <Text size="T200" priority="300" style={{ padding: config.space.S200 }}>
            {issue.message}
          </Text>
        )}
        {issue.fixes.slice(0, MAX_FIXES).map((fix) => (
          <MenuItem
            key={fix}
            role="menuitem"
            size="300"
            radii="300"
            onClick={() => applyFix(issue, fix)}
          >
            <Text size="T300" truncate>
              {fix ? <b>{fix}</b> : `Remove “${issue.text}”`}
            </Text>
          </MenuItem>
        ))}
        {issue.spelling && issue.fixes.length === 0 && (
          <Text size="T200" priority="300" style={{ padding: config.space.S200 }}>
            No suggestions
          </Text>
        )}
      </Box>
      <Line size="300" />
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
        {issue.spelling && (
          <MenuItem role="menuitem" size="300" radii="300" onClick={() => addToDictionary(issue)}>
            <Text size="T300">Add to Dictionary</Text>
          </MenuItem>
        )}
        <MenuItem role="menuitem" size="300" radii="300" onClick={() => ignore(issue)}>
          <Text size="T300">Ignore</Text>
        </MenuItem>
      </Box>
    </Menu>
  );
}

export function SpellcheckMenu({ controls }: { controls: SpellcheckControls }) {
  const { menu } = controls;
  return (
    <PopOut
      anchor={menu?.rect}
      position="Bottom"
      align="Start"
      offset={4}
      content={menu && <SpellcheckMenuContent menu={menu} controls={controls} />}
    />
  );
}
