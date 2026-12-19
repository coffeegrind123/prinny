import { useCallback, useEffect, useMemo } from 'react';
import { Editor } from 'slate';
import { Badge, Box, config, Text } from 'folds';
import { Room } from 'matrix-js-sdk';
import { Command, useCommands } from '../../hooks/useCommands';
import { useBotCommands, type BotCommandEntry } from '../../hooks/useBotCommands';
import {
  AutocompleteItem,
  AutocompleteMenu,
  AutocompleteQuery,
  createCommandElement,
  moveCursor,
  replaceWithElement,
  useAutocompleteNavigation,
} from '../../components/editor';
import { UseAsyncSearchOptions, useAsyncSearch } from '../../hooks/useAsyncSearch';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMapStyleUrl } from '../../hooks/useMapStyleUrl';

type CommandAutoCompleteHandler = (commandName: string) => void;

type CommandAutocompleteProps = {
  room: Room;
  editor: Editor;
  query: AutocompleteQuery<string>;
  requestClose: () => void;
};

const SEARCH_OPTIONS: UseAsyncSearchOptions = {
  matchOptions: {
    contain: true,
  },
};

/**
 * One row in the menu.
 *
 * Built-ins and bot commands share a list rather than sitting in separate
 * sections: a user typing `/st` wants everything that starts that way, and
 * splitting the list means the thing they want can be below the fold of a
 * section they were not looking at. The bot badge carries the distinction.
 */
type Suggestion = {
  /** Name shown to the user, without the slash. */
  name: string;
  /** What gets inserted — may carry `@bot` addressing. */
  insertName: string;
  description: string;
  args?: string;
  /** Absent for this client's own commands. */
  botName?: string;
};

export function CommandAutocomplete({
  room,
  editor,
  query,
  requestClose,
}: CommandAutocompleteProps) {
  const mx = useMatrixClient();
  const commands = useCommands(mx, room);
  const mapStyleUrl = useMapStyleUrl();

  const builtInNames = useMemo(() => {
    const names = Object.keys(commands) as Command[];
    // Offering `/location` on a homeserver that publishes no `m.tile_server`
    // would autocomplete to a picker with no map in it. Suggesting an action
    // that cannot complete is worse than not suggesting it.
    if (mapStyleUrl) return names;
    return names.filter((name) => name !== Command.Location);
  }, [commands, mapStyleUrl]);

  const botCommands = useBotCommands(room, builtInNames);

  const suggestions = useMemo<Suggestion[]>(() => {
    const builtIn: Suggestion[] = builtInNames.map((name) => {
      const suggestion: Suggestion = {
        name,
        insertName: name,
        description: commands[name].description,
      };
      if (commands[name].args) suggestion.args = commands[name].args;
      return suggestion;
    });

    const fromBots: Suggestion[] = botCommands.map((entry: BotCommandEntry) => {
      const suggestion: Suggestion = {
        name: entry.name,
        insertName: entry.insertName,
        description: entry.description,
        botName: entry.botName,
      };
      if (entry.args) suggestion.args = entry.args;
      return suggestion;
    });

    return [...builtIn, ...fromBots];
  }, [builtInNames, commands, botCommands]);

  const [result, search, resetSearch] = useAsyncSearch(
    suggestions,
    useCallback((suggestion: Suggestion) => suggestion.name, []),
    SEARCH_OPTIONS,
  );

  const autoCompleteItems = result ? result.items : suggestions;

  useEffect(() => {
    if (query.text) search(query.text);
    else resetSearch();
  }, [query.text, search, resetSearch]);

  const handleAutocomplete: CommandAutoCompleteHandler = (insertName) => {
    const cmdEl = createCommandElement(insertName);
    replaceWithElement(editor, query.range, cmdEl);
    moveCursor(editor, true);
    requestClose();
  };

  const activeIndex = useAutocompleteNavigation({
    count: autoCompleteItems.length,
    resetKey: query.text,
    accept: (index) => {
      const suggestion = autoCompleteItems[index];
      if (suggestion) {
        handleAutocomplete(suggestion.insertName);
      }
    },
  });

  return autoCompleteItems.length === 0 ? null : (
    <AutocompleteMenu
      headerContent={
        <Box grow="Yes" direction="Row" gap="200" justifyContent="SpaceBetween">
          <Text size="L400">Commands</Text>
        </Box>
      }
      requestClose={requestClose}
    >
      {autoCompleteItems.map((suggestion, index) => (
        <AutocompleteItem
          key={`${suggestion.botName ?? ''}/${suggestion.insertName}`}
          active={index === activeIndex}
          style={{ height: 'unset' }}
          onSelect={() => handleAutocomplete(suggestion.insertName)}
        >
          <Box
            style={{ padding: `${config.space.S300} 0` }}
            grow="Yes"
            direction="Column"
            gap="100"
            justifyContent="SpaceBetween"
          >
            <Box direction="Row" gap="200" alignItems="Center">
              <Text style={{ flexGrow: 1 }} size="B400" truncate>
                {suggestion.args ? `/${suggestion.name} ${suggestion.args}` : `/${suggestion.name}`}
              </Text>
              {suggestion.botName && (
                <Badge as="span" size="400" variant="Secondary" fill="Soft" radii="Pill">
                  <Text as="span" size="L400" truncate>
                    {suggestion.botName}
                  </Text>
                </Badge>
              )}
            </Box>
            <Text truncate priority="300" size="T200">
              {suggestion.description}
            </Text>
          </Box>
        </AutocompleteItem>
      ))}
    </AutocompleteMenu>
  );
}
