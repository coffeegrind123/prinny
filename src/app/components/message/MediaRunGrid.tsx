import { ReactNode, createContext, useContext, useState } from 'react';
import { Text } from 'folds';
import { ScreenSize, useScreenSizeContext } from '../../hooks/useScreenSize';
import { tileColumns, visibleTiles } from '../../utils/linkPreviews';
import * as css from './MediaRunGrid.css';

const MediaTileContext = createContext(false);

/** True inside a grid of pictures: a message there is one tile, without a header of its own. */
export const useIsMediaTile = (): boolean => useContext(MediaTileContext);

type MediaRunGridProps = {
  /** One message per picture, oldest first. */
  tiles: { eventId: string; node: ReactNode }[];
  /** The picture being jumped to. */
  focusEventId?: string;
};

/** Pictures someone sent one after another, as one grid. */
export function MediaRunGrid({ tiles, focusEventId }: MediaRunGridProps) {
  const narrow = useScreenSizeContext() === ScreenSize.Mobile;
  const [showAll, setShowAll] = useState(false);

  const { shown, hidden } = showAll
    ? { shown: tiles.length, hidden: 0 }
    : visibleTiles(tiles.length);
  // Remembered after the jump is over: older pictures that load in front of this one push it back
  // in the grid, and it must not vanish behind "+N" under the reader.
  const [visited, setVisited] = useState(focusEventId);
  if (focusEventId && focusEventId !== visited) setVisited(focusEventId);
  if (tiles.findIndex(({ eventId }) => eventId === visited) >= shown) setShowAll(true);

  return (
    <div
      className={css.Grid}
      style={{
        gridTemplateColumns: `repeat(${tileColumns(shown + (hidden ? 1 : 0), narrow)}, 1fr)`,
      }}
      data-media-grid=""
    >
      <MediaTileContext.Provider value>
        {tiles.slice(0, shown).map(({ node }) => node)}
      </MediaTileContext.Provider>
      {hidden > 0 && (
        <button
          type="button"
          className={css.MoreTile}
          aria-label={`Show ${hidden} more`}
          onClick={() => setShowAll(true)}
        >
          <Text as="span" size="H3">
            +{hidden}
          </Text>
        </button>
      )}
    </div>
  );
}
