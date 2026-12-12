import { describe, expect, it } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';
import { addRecentEmoji, getRecentEmojis } from './recent-emoji';

const fakeClient = (data: Record<string, unknown> = {}) => {
  const store = { ...data };
  return {
    store,
    getAccountData: (type: string) =>
      store[type] === undefined ? undefined : { getContent: () => store[type] },
    setAccountData: (type: string, content: unknown) => {
      store[type] = content;
      return Promise.resolve({});
    },
  } as unknown as MatrixClient & { store: Record<string, unknown> };
};

describe('addRecentEmoji', () => {
  // Emojibase 18 dropped the redundant U+FE0F from emoji like ⌚, so a list
  // written by an older build holds "⌚️" while the board now sends "⌚".
  it('counts an emoji with and without U+FE0F as one entry', () => {
    const mx = fakeClient({
      'm.recent_emoji': { recent_emoji: [{ emoji: '⌚️', total: 3 }] },
    });

    addRecentEmoji(mx, '⌚');

    expect(mx.store['m.recent_emoji']).toEqual({
      recent_emoji: [{ emoji: '⌚', total: 4 }],
    });
    expect(getRecentEmojis(mx)).toHaveLength(1);
  });

  it('moves a repeated emoji to the front', () => {
    const mx = fakeClient();
    addRecentEmoji(mx, '😀');
    addRecentEmoji(mx, '🐳');
    addRecentEmoji(mx, '😀');

    expect(mx.store['m.recent_emoji']).toEqual({
      recent_emoji: [
        { emoji: '😀', total: 2 },
        { emoji: '🐳', total: 1 },
      ],
    });
  });
});
