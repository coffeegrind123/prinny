import { useMemo } from 'react';
import { FocusTrap } from '../../../components/focus-trap';
import {
  Badge,
  Box,
  Header,
  Icon,
  IconButton,
  Icons,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Scroll,
  Text,
  config,
} from 'folds';
import { Modal, DialogTitle } from '../../../components/dialog';
import {
  Command,
  CommandCategory,
  CommandContent,
  CommandRecord,
} from '../../../hooks/useCommands';
import { BotCommandEntry } from '../../../hooks/useBotCommands';
import { stopPropagation } from '../../../utils/keyboard';
import { ModalFlexScroll } from '../../../styles/Modal.css';

const CATEGORY_ORDER: CommandCategory[] = [
  CommandCategory.Messages,
  CommandCategory.Actions,
  CommandCategory.Admin,
  CommandCategory.Advanced,
  CommandCategory.Effects,
  CommandCategory.Calls,
];

type CommandRowProps = {
  name: string;
  args?: string;
  description: string;
  botName?: string;
};

function CommandRow({ name, args, description, botName }: CommandRowProps) {
  return (
    <Box direction="Column" gap="100">
      <Box direction="Row" gap="200" alignItems="Center">
        <Text size="T300" style={{ flexGrow: 1, overflowWrap: 'anywhere' }}>
          <code>{args ? `/${name} ${args}` : `/${name}`}</code>
        </Text>
        {botName && (
          <Badge as="span" size="400" variant="Secondary" fill="Soft" radii="Pill">
            <Text as="span" size="L400" truncate>
              {botName}
            </Text>
          </Badge>
        )}
      </Box>
      <Text size="T200" priority="300">
        {description}
      </Text>
    </Box>
  );
}

type CommandHelpPromptProps = {
  commands: CommandRecord;
  botCommands: BotCommandEntry[];
  /** `/location` is only offered where the homeserver has a map to show. */
  showLocation: boolean;
  requestClose: () => void;
};

/** /help: every command this client has, by category, then the bots' commands in this room. */
export function CommandHelpPrompt({
  commands,
  botCommands,
  showLocation,
  requestClose,
}: CommandHelpPromptProps) {
  const sections = useMemo(() => {
    const all = (Object.values(commands) as CommandContent[]).filter(
      (command) => showLocation || command.name !== Command.Location,
    );
    return CATEGORY_ORDER.map((category) => ({
      category,
      items: all
        .filter((command) => command.category === category)
        .sort((a, b) => a.name.localeCompare(b.name)),
    })).filter((section) => section.items.length > 0);
  }, [commands, showLocation]);

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            clickOutsideDeactivates: true,
            onDeactivate: requestClose,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Modal size="500" flexHeight>
            <Box grow="Yes" direction="Column">
              <Header
                size="500"
                style={{ padding: config.space.S200, paddingLeft: config.space.S400 }}
              >
                <Box grow="Yes">
                  <DialogTitle size="H4">Commands</DialogTitle>
                </Box>
                <Box shrink="No">
                  <IconButton size="300" radii="300" onClick={requestClose} aria-label="Close">
                    <Icon src={Icons.Cross} />
                  </IconButton>
                </Box>
              </Header>
              <Box grow="Yes">
                <Scroll className={ModalFlexScroll} size="300" hideTrack>
                  <Box style={{ padding: config.space.S400 }} direction="Column" gap="500">
                    {sections.map(({ category, items }) => (
                      <Box key={category} direction="Column" gap="300">
                        <Text size="L400">{category}</Text>
                        {items.map((command) => (
                          <CommandRow
                            key={command.name}
                            name={command.name}
                            args={command.args}
                            description={command.description}
                          />
                        ))}
                      </Box>
                    ))}
                    {botCommands.length > 0 && (
                      <Box direction="Column" gap="300">
                        <Text size="L400">Bots in this room</Text>
                        {botCommands.map((entry) => (
                          <CommandRow
                            key={`${entry.botName}/${entry.insertName}`}
                            name={entry.name}
                            args={entry.args}
                            description={entry.description}
                            botName={entry.botName}
                          />
                        ))}
                      </Box>
                    )}
                  </Box>
                </Scroll>
              </Box>
            </Box>
          </Modal>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
