import { FormEventHandler, useState } from 'react';
import { Box, Button, Chip, Icon, Icons, Input, Text, config } from 'folds';
import { Switch } from '../../../components/labelled-control';
import { SequenceCard } from '../../../components/sequence-card';
import { SequenceCardStyle } from '../styles.css';
import { SettingTile } from '../../../components/setting-tile';
import { Option, OptionPicker } from '../menu/OptionPicker';
import { useSetting } from '../../../state/hooks/settings';
import { SpellcheckDialect, Spellchecker, settingsAtom } from '../../../state/settings';
import { supportsHighlights } from '../../../spellcheck/highlights';
import { normalizeWord } from '../../../spellcheck/text';
import { EnglishDialect } from '../../../spellcheck/types';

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

function SpellcheckSettings() {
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

export function SpellcheckTiles() {
  return (
    <SequenceCard className={SequenceCardStyle} variant="SurfaceVariant" direction="Column">
      <SpellcheckSettings />
    </SequenceCard>
  );
}
