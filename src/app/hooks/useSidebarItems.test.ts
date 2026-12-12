import { describe, expect, it } from 'vitest';
import { MatrixClient } from 'matrix-js-sdk';
import { parseSidebar } from './useSidebarItems';

// A client whose joined rooms are all spaces; any other id is a space we have left.
const client = (joined: string[]) =>
  ({
    getRoom: (roomId: string) =>
      joined.includes(roomId)
        ? {
            roomId,
            getMyMembership: () => 'join',
            getLiveTimeline: () => ({
              getState: () => ({
                getStateEvents: () => ({ getContent: () => ({ type: 'm.space' }) }),
              }),
            }),
          }
        : null,
  }) as unknown as MatrixClient;

describe('parseSidebar', () => {
  it('drops a folder whose spaces were all left', () => {
    const items = parseSidebar(client(['!kept']), [], {
      sidebar: ['!kept', { id: 'f1', name: 'Old', content: ['!gone1', '!gone2'] }],
    });
    expect(items).toEqual(['!kept']);
  });

  it('keeps a folder with at least one joined space', () => {
    const items = parseSidebar(client(['!a']), [], {
      sidebar: [{ id: 'f1', content: ['!a', '!gone'] }],
    });
    expect(items).toEqual([{ id: 'f1', content: ['!a'] }]);
  });
});
