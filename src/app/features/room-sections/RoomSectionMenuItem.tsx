import { MouseEventHandler, useState } from 'react';
import { FocusTrap } from '../../components/focus-trap';
import { Box, Icon, Icons, Line, PopOut, RectCords, Spinner, Text, config } from 'folds';
import { Menu, MenuItem } from '../../components/menu';
import { stopPropagation } from '../../utils/keyboard';
import {
  useRoomSection,
  useRoomSectionSettings,
  useSectionActions,
  useSectionsEnabled,
} from '../../hooks/useRoomSections';
import { orderedSectionTags, SectionTag } from '../../utils/roomSections';
import { SectionPrompt } from './SectionPrompt';
import { useSectionSpaceKey } from './useSectionSpaceKey';

type RoomSectionMenuItemProps = {
  roomId: string;
  requestClose: () => void;
};

/**
 * "Section" in a room's menu, opening the list of sections (Element's "Move to section"):
 * picking the room's own section takes it out, as in Element; "New Section" opens the dialog
 * with this room already picked.
 */
export function RoomSectionMenuItem({ roomId, requestClose }: RoomSectionMenuItemProps) {
  const enabled = useSectionsEnabled();
  const sections = useRoomSectionSettings();
  const current = useRoomSection(roomId);
  const actions = useSectionActions();
  const spaceKey = useSectionSpaceKey();
  const [anchor, setAnchor] = useState<RectCords>();
  const [moving, setMoving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();

  if (!enabled) return null;

  const tags = orderedSectionTags(sections);

  const handleOpen: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setAnchor(evt.currentTarget.getBoundingClientRect());
  };

  const move = (target: SectionTag | undefined) => {
    if (moving) return;
    setMoving(true);
    setError(undefined);
    actions
      .moveRoom(roomId, target)
      .then(() => {
        setAnchor(undefined);
        requestClose();
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not move the room.');
      })
      .finally(() => setMoving(false));
  };

  return (
    <>
      {creating && (
        <SectionPrompt
          spaceKey={spaceKey}
          preselectedRoomId={roomId}
          requestClose={() => {
            setCreating(false);
            requestClose();
          }}
        />
      )}
      <PopOut
        anchor={anchor}
        offset={5}
        position="Right"
        align="Start"
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: () => setAnchor(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) =>
                evt.key === 'ArrowDown' || evt.key === 'ArrowRight',
              isKeyBackward: (evt: KeyboardEvent) =>
                evt.key === 'ArrowUp' || evt.key === 'ArrowLeft',
              escapeDeactivates: stopPropagation,
            }}
          >
            <Menu style={{ maxWidth: '220px' }}>
              <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
                {tags.map((tag) => (
                  <MenuItem
                    key={tag}
                    size="300"
                    radii="300"
                    aria-pressed={tag === current}
                    disabled={moving}
                    onClick={() => move(tag === current ? undefined : tag)}
                    after={tag === current ? <Icon size="100" src={Icons.Check} /> : undefined}
                  >
                    <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                      {tag === current ? <b>{sections.data[tag].name}</b> : sections.data[tag].name}
                    </Text>
                  </MenuItem>
                ))}
                {tags.length === 0 && (
                  <Text size="T200" priority="300" style={{ padding: config.space.S100 }}>
                    No sections yet.
                  </Text>
                )}
                {error && (
                  <Text size="T200" style={{ padding: config.space.S100 }}>
                    {error}
                  </Text>
                )}
              </Box>
              <Line variant="Surface" size="300" />
              <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
                <MenuItem
                  size="300"
                  radii="300"
                  disabled={moving}
                  onClick={() => {
                    setAnchor(undefined);
                    setCreating(true);
                  }}
                  after={<Icon size="100" src={Icons.Plus} />}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    New Section
                  </Text>
                </MenuItem>
                {current && (
                  <MenuItem
                    size="300"
                    radii="300"
                    disabled={moving}
                    onClick={() => move(undefined)}
                    after={<Icon size="100" src={Icons.Cross} />}
                  >
                    <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                      Remove from Section
                    </Text>
                  </MenuItem>
                )}
              </Box>
            </Menu>
          </FocusTrap>
        }
      >
        <MenuItem
          size="300"
          radii="300"
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          aria-pressed={!!anchor}
          onClick={handleOpen}
          after={
            moving ? (
              <Spinner size="100" variant="Secondary" />
            ) : (
              <Icon size="100" src={Icons.ChevronRight} />
            )
          }
        >
          <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
            {current ? `Section: ${sections.data[current]?.name}` : 'Move to Section'}
          </Text>
        </MenuItem>
      </PopOut>
    </>
  );
}
