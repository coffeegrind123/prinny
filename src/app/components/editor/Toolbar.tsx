import { FocusTrap } from '../focus-trap';
import {
  Badge,
  Box,
  config,
  Icon,
  IconButton,
  Icons,
  IconSrc,
  Line,
  PopOut,
  RectCords,
  Scroll,
  Text,
  Tooltip,
  TooltipProvider,
  toRem,
} from 'folds';
import { Menu, MenuKind } from '../menu';
import { MouseEventHandler, ReactNode, useState } from 'react';
import { ReactEditor, useSlate } from 'slate-react';
import {
  headingLevel,
  isAnyMarkActive,
  isBlockActive,
  isMarkActive,
  removeAllMark,
  safeFocusEditor,
  toggleBlock,
  toggleMark,
} from './utils';
import * as css from './Editor.css';
import { BlockType, MarkType } from './types';
import { HeadingLevel } from './slate';
import { KeySymbol } from '../../utils/key-symbol';
import { useSetting } from '../../state/hooks/settings';
import { settingsAtom } from '../../state/settings';
import { stopPropagation } from '../../utils/keyboard';
import { getKeybindDefinition } from '../../state/keybinds';
import { formatKeyCombo } from '../../utils/key-display';

function resolveFormatKey(id: string, fallback: string): string {
  try {
    const raw = localStorage.getItem('settings');
    if (raw) {
      const settings = JSON.parse(raw);
      const keys = settings.keybinds?.[id] ?? getKeybindDefinition(id)?.defaultKeys ?? fallback;
      return formatKeyCombo(keys);
    }
  } catch {
    // Malformed stored keybind — fall through to the default below.
  }
  return formatKeyCombo(getKeybindDefinition(id)?.defaultKeys ?? fallback);
}

function BtnTooltip({ text, shortCode }: { text: string; shortCode?: string }) {
  return (
    <Tooltip style={{ padding: config.space.S300 }}>
      <Box gap="200" direction="Column" alignItems="Center">
        <Text align="Center">{text}</Text>
        {shortCode && (
          <Badge as="kbd" radii="300" size="500">
            <Text size="T200" align="Center">
              {shortCode}
            </Text>
          </Badge>
        )}
      </Box>
    </Tooltip>
  );
}

type MarkButtonProps = { format: MarkType; icon: IconSrc; label: string; tooltip: ReactNode };
export function MarkButton({ format, icon, label, tooltip }: MarkButtonProps) {
  const editor = useSlate();
  const disableInline = isBlockActive(editor, BlockType.CodeBlock);

  if (disableInline) {
    removeAllMark(editor);
  }

  const handleClick = () => {
    toggleMark(editor, format);
    safeFocusEditor(editor);
  };

  return (
    <TooltipProvider tooltip={tooltip} delay={500}>
      {(triggerRef) => (
        <IconButton
          ref={triggerRef}
          variant="SurfaceVariant"
          onClick={handleClick}
          aria-label={label}
          aria-pressed={isMarkActive(editor, format)}
          size="400"
          radii="300"
          disabled={disableInline}
        >
          <Icon size="200" src={icon} />
        </IconButton>
      )}
    </TooltipProvider>
  );
}

type BlockButtonProps = {
  format: BlockType;
  icon: IconSrc;
  label: string;
  tooltip: ReactNode;
};
export function BlockButton({ format, icon, label, tooltip }: BlockButtonProps) {
  const editor = useSlate();

  const handleClick = () => {
    toggleBlock(editor, format, { level: 1 });
    safeFocusEditor(editor);
  };

  return (
    <TooltipProvider tooltip={tooltip} delay={500}>
      {(triggerRef) => (
        <IconButton
          ref={triggerRef}
          variant="SurfaceVariant"
          onClick={handleClick}
          aria-label={label}
          aria-pressed={isBlockActive(editor, format)}
          size="400"
          radii="300"
        >
          <Icon size="200" src={icon} />
        </IconButton>
      )}
    </TooltipProvider>
  );
}

export function HeadingBlockButton() {
  const editor = useSlate();
  const level = headingLevel(editor);
  const [anchor, setAnchor] = useState<RectCords>();
  const isActive = isBlockActive(editor, BlockType.Heading);

  const handleMenuSelect = (selectedLevel: HeadingLevel) => {
    setAnchor(undefined);
    toggleBlock(editor, BlockType.Heading, { level: selectedLevel });
    safeFocusEditor(editor);
  };

  const handleMenuOpen: MouseEventHandler<HTMLButtonElement> = (evt) => {
    if (isActive) {
      toggleBlock(editor, BlockType.Heading);
      return;
    }
    setAnchor(evt.currentTarget.getBoundingClientRect());
  };
  return (
    <PopOut
      anchor={anchor}
      offset={5}
      position="Top"
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: () => setAnchor(undefined),
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) =>
              evt.key === 'ArrowDown' || evt.key === 'ArrowRight',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp' || evt.key === 'ArrowLeft',
            escapeDeactivates: stopPropagation,
          }}
        >
          <Menu kind={MenuKind.Panel} aria-label="Headings" style={{ padding: config.space.S100 }}>
            <Box gap="100">
              <TooltipProvider
                tooltip={
                  <BtnTooltip
                    text="Heading 1"
                    shortCode={resolveFormatKey('format-heading-1', 'mod+1')}
                  />
                }
                delay={500}
              >
                {(triggerRef) => (
                  <IconButton
                    aria-label="Heading 1"
                    ref={triggerRef}
                    onClick={() => handleMenuSelect(1)}
                    size="400"
                    radii="300"
                  >
                    <Icon size="200" src={Icons.Heading1} />
                  </IconButton>
                )}
              </TooltipProvider>
              <TooltipProvider
                tooltip={
                  <BtnTooltip
                    text="Heading 2"
                    shortCode={resolveFormatKey('format-heading-2', 'mod+2')}
                  />
                }
                delay={500}
              >
                {(triggerRef) => (
                  <IconButton
                    aria-label="Heading 2"
                    ref={triggerRef}
                    onClick={() => handleMenuSelect(2)}
                    size="400"
                    radii="300"
                  >
                    <Icon size="200" src={Icons.Heading2} />
                  </IconButton>
                )}
              </TooltipProvider>
              <TooltipProvider
                tooltip={
                  <BtnTooltip
                    text="Heading 3"
                    shortCode={resolveFormatKey('format-heading-3', 'mod+3')}
                  />
                }
                delay={500}
              >
                {(triggerRef) => (
                  <IconButton
                    aria-label="Heading 3"
                    ref={triggerRef}
                    onClick={() => handleMenuSelect(3)}
                    size="400"
                    radii="300"
                  >
                    <Icon size="200" src={Icons.Heading3} />
                  </IconButton>
                )}
              </TooltipProvider>
            </Box>
          </Menu>
        </FocusTrap>
      }
    >
      <IconButton
        aria-label="Headings"
        style={{ width: 'unset' }}
        variant="SurfaceVariant"
        onClick={handleMenuOpen}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-pressed={isActive}
        size="400"
        radii="300"
      >
        <Icon size="200" src={level ? Icons[`Heading${level}`] : Icons.Heading1} />
        <Icon size="200" src={isActive ? Icons.Cross : Icons.ChevronBottom} />
      </IconButton>
    </PopOut>
  );
}

type ExitFormattingProps = { tooltip: ReactNode };
export function ExitFormatting({ tooltip }: ExitFormattingProps) {
  const editor = useSlate();

  const handleClick = () => {
    if (isAnyMarkActive(editor)) {
      removeAllMark(editor);
    } else if (!isBlockActive(editor, BlockType.Paragraph)) {
      toggleBlock(editor, BlockType.Paragraph);
    }
    safeFocusEditor(editor);
  };

  return (
    <TooltipProvider tooltip={tooltip} delay={500}>
      {(triggerRef) => (
        <IconButton
          ref={triggerRef}
          variant="SurfaceVariant"
          onClick={handleClick}
          size="400"
          radii="300"
        >
          <Text size="B400">{`Exit ${KeySymbol.Hyper}`}</Text>
        </IconButton>
      )}
    </TooltipProvider>
  );
}

export function Toolbar() {
  const editor = useSlate();
  const [keybinds] = useSetting(settingsAtom, 'keybinds');
  const disableInline = isBlockActive(editor, BlockType.CodeBlock);

  function kbd(id: string, fallback: string): string {
    const keys = keybinds[id] ?? getKeybindDefinition(id)?.defaultKeys ?? fallback;
    return formatKeyCombo(keys);
  }

  const canEscape = isBlockActive(editor, BlockType.Paragraph)
    ? isAnyMarkActive(editor)
    : ReactEditor.isFocused(editor);
  const [isMarkdown, setIsMarkdown] = useSetting(settingsAtom, 'isMarkdown');

  return (
    <Box className={css.EditorToolbarBase}>
      <Scroll direction="Horizontal" size="0">
        <Box className={css.EditorToolbar} alignItems="Center" gap="300">
          <>
            <Box shrink="No" gap="100">
              <MarkButton
                format={MarkType.Bold}
                label="Bold"
                icon={Icons.Bold}
                tooltip={<BtnTooltip text="Bold" shortCode={kbd('format-bold', 'mod+b')} />}
              />
              <MarkButton
                format={MarkType.Italic}
                label="Italic"
                icon={Icons.Italic}
                tooltip={<BtnTooltip text="Italic" shortCode={kbd('format-italic', 'mod+i')} />}
              />
              <MarkButton
                format={MarkType.Underline}
                label="Underline"
                icon={Icons.Underline}
                tooltip={
                  <BtnTooltip text="Underline" shortCode={kbd('format-underline', 'mod+u')} />
                }
              />
              <MarkButton
                format={MarkType.StrikeThrough}
                label="Strike Through"
                icon={Icons.Strike}
                tooltip={
                  <BtnTooltip
                    text="Strike Through"
                    shortCode={kbd('format-strikethrough', 'mod+s')}
                  />
                }
              />
              <MarkButton
                format={MarkType.Code}
                label="Inline Code"
                icon={Icons.Code}
                tooltip={
                  <BtnTooltip text="Inline Code" shortCode={kbd('format-inline-code', 'mod+[')} />
                }
              />
              <MarkButton
                format={MarkType.Spoiler}
                label="Spoiler"
                icon={Icons.EyeBlind}
                tooltip={<BtnTooltip text="Spoiler" shortCode={kbd('format-spoiler', 'mod+h')} />}
              />
            </Box>
            <Line variant="SurfaceVariant" direction="Vertical" style={{ height: toRem(12) }} />
          </>
          <Box shrink="No" gap="100">
            <BlockButton
              format={BlockType.BlockQuote}
              label="Block Quote"
              icon={Icons.BlockQuote}
              tooltip={
                <BtnTooltip text="Block Quote" shortCode={kbd('format-block-quote', "mod+'")} />
              }
            />
            <BlockButton
              format={BlockType.CodeBlock}
              label="Block Code"
              icon={Icons.BlockCode}
              tooltip={
                <BtnTooltip text="Block Code" shortCode={kbd('format-code-block', 'mod+;')} />
              }
            />
            <BlockButton
              format={BlockType.OrderedList}
              label="Ordered List"
              icon={Icons.OrderList}
              tooltip={
                <BtnTooltip text="Ordered List" shortCode={kbd('format-ordered-list', 'mod+7')} />
              }
            />
            <BlockButton
              format={BlockType.UnorderedList}
              label="Unordered List"
              icon={Icons.UnorderList}
              tooltip={
                <BtnTooltip
                  text="Unordered List"
                  shortCode={kbd('format-unordered-list', 'mod+8')}
                />
              }
            />
            <HeadingBlockButton />
          </Box>
          {canEscape && (
            <>
              <Line variant="SurfaceVariant" direction="Vertical" style={{ height: toRem(12) }} />
              <Box shrink="No" gap="100">
                <ExitFormatting
                  tooltip={
                    <BtnTooltip
                      text="Exit Formatting"
                      shortCode={`Esc, ${kbd('format-clear', 'mod+e')}`}
                    />
                  }
                />
              </Box>
            </>
          )}
          <Box className={css.MarkdownBtnBox} shrink="No" grow="Yes" justifyContent="End">
            <TooltipProvider
              align="End"
              tooltip={<BtnTooltip text={isMarkdown ? 'Disable Markdown' : 'Enable Markdown'} />}
              delay={500}
            >
              {(triggerRef) => (
                <IconButton
                  aria-label={isMarkdown ? 'Turn off Markdown' : 'Turn on Markdown'}
                  ref={triggerRef}
                  variant="SurfaceVariant"
                  onClick={() => setIsMarkdown(!isMarkdown)}
                  aria-pressed={isMarkdown}
                  size="300"
                  radii="300"
                  disabled={disableInline || !!isAnyMarkActive(editor)}
                >
                  <Icon size="200" src={Icons.Markdown} filled={isMarkdown} />
                </IconButton>
              )}
            </TooltipProvider>
            <span />
          </Box>
        </Box>
      </Scroll>
    </Box>
  );
}
