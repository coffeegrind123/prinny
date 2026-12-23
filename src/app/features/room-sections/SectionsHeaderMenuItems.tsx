import { useState } from 'react';
import { useAtom } from 'jotai';
import { Icon, Icons, Text } from 'folds';
import { MenuItem } from '../../components/menu';
import { useRoomSectionSettings, useSectionsEnabled } from '../../hooks/useRoomSections';
import { useClosedNavCategoriesAtom } from '../../state/hooks/closedNavCategories';
import { orderedSectionTags } from '../../utils/roomSections';
import { SectionPrompt } from './SectionPrompt';
import { sectionCategoryId } from './RoomSectionsNav';

type SectionsHeaderMenuItemsProps = {
  spaceKey: string;
  requestClose: () => void;
};

/**
 * "New Section" and "Collapse/Expand All Sections" for a view's header menu (Element puts
 * the first in its compose menu and the second on the room list header).
 */
export function SectionsHeaderMenuItems({ spaceKey, requestClose }: SectionsHeaderMenuItemsProps) {
  const enabled = useSectionsEnabled();
  const sections = useRoomSectionSettings();
  const [closedCategories, setClosedCategories] = useAtom(useClosedNavCategoriesAtom());
  const [creating, setCreating] = useState(false);

  if (!enabled) return null;

  const ids = orderedSectionTags(sections).map((tag) => sectionCategoryId(spaceKey, tag));
  const anyOpen = ids.some((id) => !closedCategories.has(id));

  const handleCollapseAll = () => {
    ids.forEach((categoryId) =>
      setClosedCategories({ type: anyOpen ? 'PUT' : 'DELETE', categoryId }),
    );
    requestClose();
  };

  return (
    <>
      {creating && (
        <SectionPrompt
          spaceKey={spaceKey}
          requestClose={() => {
            setCreating(false);
            requestClose();
          }}
        />
      )}
      <MenuItem
        size="300"
        radii="300"
        aria-pressed={creating}
        onClick={() => setCreating(true)}
        after={<Icon size="100" src={Icons.Plus} />}
      >
        <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
          New Section
        </Text>
      </MenuItem>
      {ids.length > 0 && (
        <MenuItem
          size="300"
          radii="300"
          onClick={handleCollapseAll}
          after={<Icon size="100" src={anyOpen ? Icons.ChevronTop : Icons.ChevronBottom} />}
        >
          <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
            {anyOpen ? 'Collapse All Sections' : 'Expand All Sections'}
          </Text>
        </MenuItem>
      )}
    </>
  );
}
