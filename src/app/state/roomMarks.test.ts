import { describe, expect, it } from 'vitest';
import { pruneMarks } from './roomMarks';

const v12Id = (n: number) => `!${String(n).padStart(43, 'x')}`;

describe('pruneMarks', () => {
  it('keeps the newest marks within the count cap', () => {
    const rooms = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [v12Id(i), i]));
    const kept = pruneMarks(rooms);
    expect(Object.keys(kept)).toHaveLength(800);
    expect(kept[v12Id(899)]).toBe(899);
    expect(kept[v12Id(0)]).toBeUndefined();
  });

  it('stays under the size homeservers accept for account data', () => {
    const longId = (n: number) => `!${n}:${'s'.repeat(120)}.example.org`;
    const rooms = Object.fromEntries(Array.from({ length: 800 }, (_, i) => [longId(i), i]));
    const kept = pruneMarks(rooms);
    expect(new TextEncoder().encode(JSON.stringify({ rooms: kept })).length).toBeLessThanOrEqual(
      60000,
    );
  });
});
