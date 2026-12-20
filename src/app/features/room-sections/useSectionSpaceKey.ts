import { useSpaceOptionally } from '../../hooks/useSpace';
import { HOME_SPACE_KEY } from '../../utils/roomSections';

/**
 * The space key a section made here is filed under: the open space, or Element's Home for
 * every view outside a space (Home, Rooms, Direct). See `showsWhenEmpty`.
 */
export const useSectionSpaceKey = (): string => useSpaceOptionally()?.roomId ?? HOME_SPACE_KEY;
