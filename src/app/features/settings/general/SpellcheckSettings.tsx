import { FormEventHandler, MouseEventHandler, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Icon,
  Icons,
  Input,
  Menu,
  MenuItem,
  PopOut,
  RectCords,
  Switch,
  Text,
  config,
} from 'folds';
import { FocusTrap } from 'focus-trap-react';
import { SettingTile } from '../../../components/setting-tile';
import { useSetting } from '../../../state/hooks/settings';
import { SpellcheckDialect, Spellchecker, settingsAtom } from '../../../state/settings';
import { supportsHighlights } from '../../../spellcheck/highlights';
import { normalizeWord } from '../../../spellcheck/text';
import { EnglishDialect } from '../../../spellcheck/types';
import { stopPropagation } from '../../../utils/keyboard';

type Option<T extends string> = { value: T; name: string };

const CHECKERS: Option<Spellchecker>[] = [
  { value: Spellchecker.Harper, name: 'Harper' },
  { value: Spellchecker.System, name: 'System' },
  { value: Spellchecker.Off, name: 'Off' },
];

const DIALECTS: Option<SpellcheckDialect>[] = [
  { value: 'auto', name: 'Automatic' },
  { value: EnglishDialect.American, name: 'American' },
  { value: EnglishDialect.British, name: 'British' },
  { value: EnglishDialect.Australian, name: 'Australian' },
  { value: EnglishDialect.Canadian, name: 'Canadian' },
  { value: EnglishDialect.Indian, name: 'Indian' },
];

type OptionPickerProps<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

function OptionPicker<T extends string>({ label, options, value, onChange }: OptionPickerProps<T>) {
  const [anchor, setAnchor] = useState<RectCords>();
  const name = options.find((option) => option.value === value)?.name ?? value;

  const handleOpen: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setAnchor(evt.currentTarget.getBoundingClientRect());
  };

  return (
    <PopOut
      anchor={anchor}
      offset={5}
      position="Bottom"
      align="End"
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: () => setAnchor(undefined),
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu>
            <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
              {options.map((option) => (
                <MenuItem
                  key={option.value}
                  size="300"
                  variant={option.value === value ? 'Primary' : 'Surface'}
                  radii="300"
                  onClick={() => {
                    onChange(option.value);
                    setAnchor(undefined);
                  }}
                >
                  <Text size="T300">{option.name}</Text>
                </MenuItem>
              ))}
            </Box>
          </Menu>
        </FocusTrap>
      }
    >
      <Button
        size="300"
        variant="Secondary"
        outlined
        fill="Soft"
        radii="300"
        aria-label={`${label}: ${name}`}
        after={<Icon size="300" src={Icons.ChevronBottom} />}
        onClick={handleOpen}
      >
        <Text size="T300">{name}</Text>
      </Button>
    </PopOut>
  );
}

function DictionaryEditor() {
  const [dictionary, setDictionary] = useSetting(settingsAtom, 'spellcheckDictionary');
  const [draft, setDraft] = useState('');

  const handleSubmit: FormEventHandler = (evt) => {
    evt.preventDefault();
    const words = draft.split(/[\s,]+/).filter(Boolean);
    setDictionary((current) => {
      const known = new Set(current.map(normalizeWord));
      const added = words.filter((word) => {
        const key = normalizeWord(word);
        if (known.has(key)) return false;
        known.add(key);
        return true;
      });
      return [...current, ...added];
    });
    setDraft('');
  };

  return (
    <SettingTile
      title="Personal Dictionary"
      description="Words that are never underlined. Kept on this device only."
    >
      <Box direction="Column" gap="200" style={{ paddingTop: config.space.S200 }}>
        <Box as="form" gap="200" onSubmit={handleSubmit}>
          <Box grow="Yes" direction="Column">
            <Input
              aria-label="Add a word"
              placeholder="Add a word"
              value={draft}
              onChange={(evt) => setDraft(evt.currentTarget.value)}
              variant="Secondary"
              size="300"
              radii="300"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="none"
            />
          </Box>
          <Button
            type="submit"
            size="300"
            radii="300"
            variant="Secondary"
            fill="Soft"
            disabled={!draft.trim()}
          >
            <Text size="B300">Add</Text>
          </Button>
        </Box>
        {dictionary.length > 0 && (
          <Box wrap="Wrap" gap="100">
            {dictionary.map((word) => (
              <Chip
                key={word}
                variant="Secondary"
                radii="Pill"
                aria-label={`Remove ${word}`}
                after={<Icon src={Icons.Cross} size="50" />}
                onClick={() => setDictionary((words) => words.filter((other) => other !== word))}
              >
                <Text size="T200">{word}</Text>
              </Chip>
            ))}
          </Box>
        )}
      </Box>
    </SettingTile>
  );
}

export function SpellcheckSettings() {
  const [spellchecker, setSpellchecker] = useSetting(settingsAtom, 'spellchecker');
  const [dialect, setDialect] = useSetting(settingsAtom, 'spellcheckDialect');
  const [grammar, setGrammar] = useSetting(settingsAtom, 'spellcheckGrammar');

  return (
    <Box direction="Column" gap="400">
      <SettingTile
        title="Spellchecker"
        description={
          supportsHighlights()
            ? 'Harper checks English on this device; what you write is never sent anywhere. Other languages are left to the system. Right-click or tap an underlined word to fix it.'
            : 'This webview is too old to show Harper’s underlines, so the system spellchecker is used.'
        }
        after={
          <OptionPicker
            label="Spellchecker"
            options={CHECKERS}
            value={spellchecker}
            onChange={setSpellchecker}
          />
        }
      />
      {spellchecker === Spellchecker.Harper && supportsHighlights() && (
        <>
          <SettingTile
            title="English Dialect"
            after={
              <OptionPicker
                label="English Dialect"
                options={DIALECTS}
                value={dialect}
                onChange={setDialect}
              />
            }
          />
          <SettingTile
            title="Check Grammar and Style"
            description="Also underline capitalization, punctuation, repeated words and wording."
            after={<Switch variant="Primary" value={grammar} onChange={setGrammar} />}
          />
          <DictionaryEditor />
        </>
      )}
    </Box>
  );
}
