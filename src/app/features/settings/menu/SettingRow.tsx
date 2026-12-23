import { useId, useState } from 'react';
import { useAtomValue } from 'jotai';
import { Box, Text } from 'folds';
import { Switch } from '../../../components/labelled-control';
import { SequenceCard } from '../../../components/sequence-card';
import { SettingTile } from '../../../components/setting-tile';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import { SequenceCardStyle } from '../styles.css';
import { CONTROLS } from './controls';
import type { SettingEntry } from './catalog';
import * as css from './SettingRow.css';

/** Longer than this and only the first sentence shows, with the rest behind More. */
const LONG_DESCRIPTION = 130;
const FIRST_SENTENCE = /^(.{24,}?[.!])\s+(\S[\s\S]*)$/;

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const restId = useId();
  const split = text.length > LONG_DESCRIPTION ? FIRST_SENTENCE.exec(text) : null;
  if (!split) {
    return text;
  }

  return (
    <>
      {split[1]} {open && <span id={restId}>{split[2]} </span>}
      <button
        type="button"
        className={css.More}
        aria-expanded={open}
        aria-controls={open ? restId : undefined}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Less' : 'More'}
      </button>
    </>
  );
}

function ToggleSwitch({ entry, disabled }: { entry: SettingEntry; disabled: boolean }) {
  // The catalogue types `toggle` as a boolean key, which useSetting cannot narrow to.
  const [value, setValue] = useSetting(settingsAtom, entry.toggle!);
  const shown = entry.inverted ? !value : !!value;

  return (
    <Switch
      variant="Primary"
      aria-label={entry.title}
      disabled={disabled}
      value={shown}
      onChange={(next: boolean) => setValue(entry.inverted ? !next : next)}
    />
  );
}

/** One setting. What it depends on is said, not hidden: the row stays, disabled, with the reason. */
export function SettingRow({ entry }: { entry: SettingEntry }) {
  const settings = useAtomValue(settingsAtom);
  const unmet = entry.needs?.find(({ setting, is }) => settings[setting] !== is);
  const disabled = !!unmet;
  const Control = entry.control && CONTROLS[entry.control];
  const { description } = entry;
  const text = typeof description === 'function' ? description() : description;

  const control = Control ? (
    <Control disabled={disabled} />
  ) : (
    entry.toggle && <ToggleSwitch entry={entry} disabled={disabled} />
  );

  return (
    <SequenceCard
      className={SequenceCardStyle}
      variant="SurfaceVariant"
      direction="Column"
      gap="300"
      data-dependent={entry.needs ? true : undefined}
      data-disabled={disabled || undefined}
    >
      <SettingTile
        title={entry.title}
        description={
          (text || unmet) && (
            <>
              {text && <Description text={text} />}
              {unmet && (
                <Text as="div" size="T200">
                  {unmet.reason}
                </Text>
              )}
            </>
          )
        }
        after={entry.stacked ? undefined : control}
      />
      {entry.stacked && (
        <Box direction="Column" gap="300">
          {control}
        </Box>
      )}
    </SequenceCard>
  );
}
