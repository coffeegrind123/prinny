import { KeyboardEvent, ReactNode, useRef } from 'react';
import { Box, Chip, Text } from 'folds';

export type SegmentOption<T extends string> = { value: T; name: string; before?: ReactNode };

type SegmentedPickerProps<T extends string> = {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Take the whole width, the parts sharing it equally. */
  fill?: boolean;
};

/** A short choice shown whole; a radio group for assistive tech. */
export function SegmentedPicker<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  fill,
}: SegmentedPickerProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);

  // Arrow keys move the choice, as in any radio group.
  const handleKeyDown = (evt: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[evt.key];
    if (step === undefined) {
      return;
    }
    evt.preventDefault();

    const index = options.findIndex((option) => option.value === value);
    const nextIndex = (index + step + options.length) % options.length;
    onChange(options[nextIndex].value);
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[nextIndex]?.focus();
  };

  return (
    <Box
      ref={groupRef}
      gap="100"
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      style={fill ? { width: '100%' } : undefined}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Chip
            key={option.value}
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            variant={selected ? 'Primary' : 'Secondary'}
            fill={selected ? 'Soft' : 'None'}
            outlined={selected}
            radii="Pill"
            disabled={disabled}
            before={option.before}
            style={fill ? { flex: '1 1 0', justifyContent: 'center' } : undefined}
            onClick={() => onChange(option.value)}
          >
            <Text size="B300">{option.name}</Text>
          </Chip>
        );
      })}
    </Box>
  );
}
