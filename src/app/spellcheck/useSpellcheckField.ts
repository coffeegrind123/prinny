import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atom, useAtom, useAtomValue } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { Settings, SpellcheckDialect, Spellchecker, settingsAtom } from '../state/settings';
import { useSetSetting } from '../state/hooks/settings';
import { getSpellcheckEngine } from './engine';
import { FieldAdapter, FieldIssue, FieldOptions, SpellcheckField } from './field';
import { supportsHighlights } from './highlights';
import { normalizeWord } from './text';
import { EnglishDialect } from './types';

/** Words ignored until the app restarts. */
const ignoredAtom = atom<ReadonlySet<string>>(new Set<string>());

const spellcheckSettingsAtom = selectAtom(
  settingsAtom,
  (s: Settings) => ({
    spellchecker: s.spellchecker,
    dialect: s.spellcheckDialect,
    grammar: s.spellcheckGrammar,
    dictionary: s.spellcheckDictionary,
  }),
  (a, b) =>
    a.spellchecker === b.spellchecker &&
    a.dialect === b.dialect &&
    a.grammar === b.grammar &&
    a.dictionary === b.dictionary,
);

const REGION_DIALECTS: Record<string, EnglishDialect> = {
  GB: EnglishDialect.British,
  IE: EnglishDialect.British,
  AU: EnglishDialect.Australian,
  NZ: EnglishDialect.Australian,
  CA: EnglishDialect.Canadian,
  IN: EnglishDialect.Indian,
};

const resolveDialect = (
  setting: SpellcheckDialect,
  languages: readonly string[],
): EnglishDialect => {
  if (setting !== 'auto') return setting;
  const english = languages.find((language) => /^en-/i.test(language));
  const region = english?.split('-').pop()?.toUpperCase() ?? '';
  return REGION_DIALECTS[region] ?? EnglishDialect.American;
};

export type SpellcheckMenuState = {
  issue: FieldIssue;
  rect: DOMRect;
  /** Opened from the keyboard, so the menu should take the focus. */
  keyboard: boolean;
};

type FieldTarget = { element: HTMLElement; adapter: FieldAdapter };

/**
 * Runs the spellchecker on one text field. `getTarget` must be stable; it is
 * called after mount, and may return undefined to leave the field alone.
 */
export const useSpellcheckField = (getTarget: () => FieldTarget | undefined) => {
  const settings = useAtomValue(spellcheckSettingsAtom);
  const [ignored, setIgnored] = useAtom(ignoredAtom);
  const setDictionary = useSetSetting(settingsAtom, 'spellcheckDictionary');
  const enabled = settings.spellchecker === Spellchecker.Harper && supportsHighlights();

  const fieldRef = useRef<SpellcheckField>(undefined);
  const elementRef = useRef<HTMLElement>(undefined);
  const [ownsUnderlines, setOwnsUnderlines] = useState(false);
  const [menu, setMenu] = useState<SpellcheckMenuState>();

  const options = useMemo(
    (): FieldOptions => ({
      config: {
        dialect: resolveDialect(settings.dialect, navigator.languages),
        grammar: settings.grammar,
      },
      accepted: new Set([...settings.dictionary.map(normalizeWord), ...ignored]),
      assumeEnglish: /^en\b/i.test(navigator.language),
    }),
    [settings, ignored],
  );

  useEffect(() => {
    if (!enabled) return undefined;
    const target = getTarget();
    if (!target) return undefined;
    const { element, adapter } = target;
    const engine = getSpellcheckEngine();
    const field = new SpellcheckField(adapter, engine, () =>
      setOwnsUnderlines(field.ownsUnderlines()),
    );
    fieldRef.current = field;
    elementRef.current = element;

    let pointer = '';
    const openAt = (evt: MouseEvent, keyboard: boolean): boolean => {
      const hit = field.issueAt(evt.clientX, evt.clientY);
      if (hit) setMenu({ ...hit, keyboard });
      return hit !== undefined;
    };
    const handlePointerDown = (evt: PointerEvent) => {
      pointer = evt.pointerType;
    };
    const handleClick = (evt: MouseEvent) => {
      if (pointer === 'touch') openAt(evt, false);
    };
    const handleContextMenu = (evt: MouseEvent) => {
      // A long press selects text on a phone; suggestions are on tap there.
      const type = 'pointerType' in evt ? evt.pointerType : 'mouse';
      if (type === 'touch') return;
      if (openAt(evt, type === '')) evt.preventDefault();
    };
    const handleFocusIn = () => field.setFocused(true);
    const handleFocusOut = () => field.setFocused(false);
    const handleSelection = () => {
      if (element.contains(document.activeElement)) field.schedule();
    };

    element.addEventListener('pointerdown', handlePointerDown);
    element.addEventListener('click', handleClick);
    element.addEventListener('contextmenu', handleContextMenu);
    element.addEventListener('focusin', handleFocusIn);
    element.addEventListener('focusout', handleFocusOut);
    document.addEventListener('selectionchange', handleSelection);
    const unsubscribe = engine.subscribe(field.schedule);
    // It may have been focused before this ran (autoFocus).
    if (element.contains(document.activeElement)) field.setFocused(true);

    return () => {
      element.removeEventListener('pointerdown', handlePointerDown);
      element.removeEventListener('click', handleClick);
      element.removeEventListener('contextmenu', handleContextMenu);
      element.removeEventListener('focusin', handleFocusIn);
      element.removeEventListener('focusout', handleFocusOut);
      document.removeEventListener('selectionchange', handleSelection);
      unsubscribe();
      field.destroy();
      fieldRef.current = undefined;
      setOwnsUnderlines(false);
      setMenu(undefined);
    };
  }, [enabled, getTarget]);

  useEffect(() => {
    if (enabled) fieldRef.current?.setOptions(options);
  }, [enabled, getTarget, options]);

  /** Call when the field's text may have changed. */
  const refresh = useCallback(() => {
    fieldRef.current?.schedule();
    setMenu(undefined);
  }, []);

  const closeMenu = useCallback(() => {
    setMenu((open) => {
      if (open?.keyboard) elementRef.current?.focus({ preventScroll: true });
      return undefined;
    });
  }, []);

  const applyFix = useCallback(
    (issue: FieldIssue, fix: string) => {
      closeMenu();
      fieldRef.current?.fix(issue, fix);
    },
    [closeMenu],
  );

  const ignore = useCallback(
    (issue: FieldIssue) => {
      closeMenu();
      setIgnored((words) => new Set([...words, normalizeWord(issue.text)]));
    },
    [closeMenu, setIgnored],
  );

  const addToDictionary = useCallback(
    (issue: FieldIssue) => {
      closeMenu();
      setDictionary((words) => (words.includes(issue.text) ? words : [...words, issue.text]));
    },
    [closeMenu, setDictionary],
  );

  return {
    /** For the field's `spellCheck`: undefined leaves the system checker as configured. */
    spellCheck: enabled && ownsUnderlines ? false : undefined,
    menu,
    refresh,
    closeMenu,
    applyFix,
    ignore,
    addToDictionary,
  };
};

export type SpellcheckControls = ReturnType<typeof useSpellcheckField>;
