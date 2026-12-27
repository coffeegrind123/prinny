import { ComponentProps, useState } from 'react';
import { Text } from 'folds';
import classNames from 'classnames';
import { clipText, EMBED_TEXT } from '../../utils/clipText';
import * as css from './ExpandableText.css';

type ShowMoreButtonProps = {
  expanded: boolean;
  onToggle: () => void;
};
export function ShowMoreButton({ expanded, onToggle }: ShowMoreButtonProps) {
  return (
    <Text
      as="button"
      type="button"
      size="T200"
      className={css.Toggle}
      aria-expanded={expanded}
      onClick={(evt) => {
        evt.stopPropagation();
        onToggle();
      }}
    >
      {expanded ? 'Show less' : 'Show more'}
    </Text>
  );
}

/** Text whose end may be hidden: `clipped` is the part shown, undefined when that is all of it. */
export function ClippedText({
  text,
  clipped,
  short,
  className,
  ...props
}: { text: string; clipped?: string; short?: boolean } & Omit<
  ComponentProps<typeof Text>,
  'children'
>) {
  const fade = short ? css.ClippedShort : css.Clipped;
  return (
    <Text {...props} className={classNames(css.Text, clipped !== undefined && fade, className)}>
      {clipped === undefined ? text : `${clipped}…`}
    </Text>
  );
}

type ExpandableTextProps = {
  text: string;
  onExpandedChange?: (expanded: boolean) => void;
} & Omit<ComponentProps<typeof Text>, 'children'>;

/** An embed's text, cut at the length of a classic tweet until it is asked for. */
export function ExpandableText({ text, onExpandedChange, ...props }: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false);
  const clipped = clipText(text, EMBED_TEXT);

  const handleToggle = () => {
    setExpanded(!expanded);
    onExpandedChange?.(!expanded);
  };

  return (
    <>
      <ClippedText {...props} text={text} clipped={expanded ? undefined : clipped} />
      {clipped !== undefined && <ShowMoreButton expanded={expanded} onToggle={handleToggle} />}
    </>
  );
}
