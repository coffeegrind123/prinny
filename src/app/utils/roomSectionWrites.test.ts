import { describe, expect, it, vi } from 'vitest';
import { MatrixClient, MatrixError, Room } from 'matrix-js-sdk';
import { moveRoomsToSection } from './roomSectionWrites';
import { SectionTag } from './roomSections';

const A = 'element.io.section.a' as SectionTag;
const B = 'element.io.section.b' as SectionTag;

const fakeRoom = (roomId: string, tags: Record<string, object>) => {
  const room = {
    roomId,
    tags,
    addTags: vi.fn((event: { getContent: () => { tags: Record<string, object> } }) => {
      room.tags = event.getContent().tags;
    }),
  };
  return room;
};

const fakeClient = (rooms: ReturnType<typeof fakeRoom>[], failOn?: string) => {
  const calls: string[] = [];
  const mx = {
    getRoom: (roomId: string) => rooms.find((r) => r.roomId === roomId) as unknown as Room,
    setRoomTag: vi.fn(async (roomId: string, tag: string) => {
      calls.push(`set ${roomId} ${tag}`);
      if (roomId === failOn) throw new MatrixError({ errcode: 'M_FORBIDDEN' }, 403);
      return {};
    }),
    deleteRoomTag: vi.fn(async (roomId: string, tag: string) => {
      calls.push(`del ${roomId} ${tag}`);
      return {};
    }),
  };
  return { mx: mx as unknown as MatrixClient, calls };
};

describe('moveRoomsToSection', () => {
  it('adds the new section tag before removing the old ones, then echoes locally', async () => {
    const room = fakeRoom('!r', { [B]: {}, 'm.favourite': { order: 0.5 }, 'u.keep': {} });
    const { mx, calls } = fakeClient([room]);

    const failures = await moveRoomsToSection(mx, ['!r'], A);

    expect(failures).toEqual([]);
    expect(calls).toEqual([`set !r ${A}`, `del !r ${B}`, 'del !r m.favourite']);
    expect(room.tags).toEqual({ 'u.keep': {}, [A]: {} });
  });

  it('moving out removes only the custom tags', async () => {
    const room = fakeRoom('!r', { [A]: {}, 'm.lowpriority': {} });
    const { mx, calls } = fakeClient([room]);

    await moveRoomsToSection(mx, ['!r'], undefined);

    expect(calls).toEqual([`del !r ${A}`]);
    expect(room.tags).toEqual({ 'm.lowpriority': {} });
  });

  it('reports a room that failed and leaves its tags as they were', async () => {
    const ok = fakeRoom('!ok', {});
    const bad = fakeRoom('!bad', { [B]: {} });
    const { mx } = fakeClient([ok, bad], '!bad');

    const failures = await moveRoomsToSection(mx, ['!ok', '!bad'], A);

    expect(failures.map((f) => f.item)).toEqual(['!bad']);
    expect(ok.tags).toEqual({ [A]: {} });
    expect(bad.tags).toEqual({ [B]: {} });
    expect(bad.addTags).not.toHaveBeenCalled();
  });

  it('skips rooms the client does not know', async () => {
    const { mx, calls } = fakeClient([]);
    expect(await moveRoomsToSection(mx, ['!gone'], A)).toEqual([]);
    expect(calls).toEqual([]);
  });
});
