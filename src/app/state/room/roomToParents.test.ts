import { describe, expect, it } from 'vitest';
import { createStore } from 'jotai';
import { enableMapSet } from 'immer';
import { roomToParentsAtom, spaceChildAction } from './roomToParents';

enableMapSet();

// Root lists subspaces A and B; both list the subspace S, and S lists the room R.
const seed = () => {
  const store = createStore();
  store.set(roomToParentsAtom, { type: 'PUT', parent: '!root', children: ['!a', '!b'] });
  store.set(roomToParentsAtom, { type: 'PUT', parent: '!a', children: ['!s'] });
  store.set(roomToParentsAtom, { type: 'PUT', parent: '!b', children: ['!s'] });
  store.set(roomToParentsAtom, { type: 'PUT', parent: '!s', children: ['!r'] });
  return store;
};

describe('space parent links', () => {
  it('keeps a subspace under its other parent when one parent unlists it', () => {
    const store = seed();
    store.set(roomToParentsAtom, spaceChildAction('!a', '!s', false));

    expect(store.get(roomToParentsAtom).get('!s')).toEqual(new Set(['!b']));
    expect(store.get(roomToParentsAtom).get('!r')).toEqual(new Set(['!s']));
  });

  it('makes the child top-level once its last parent unlists it', () => {
    const store = seed();
    store.set(roomToParentsAtom, spaceChildAction('!a', '!s', false));
    store.set(roomToParentsAtom, spaceChildAction('!b', '!s', false));

    expect(store.get(roomToParentsAtom).has('!s')).toBe(false);
    expect(store.get(roomToParentsAtom).get('!r')).toEqual(new Set(['!s']));
  });

  it('links a valid child', () => {
    const store = createStore();
    store.set(roomToParentsAtom, spaceChildAction('!a', '!s', true));
    expect(store.get(roomToParentsAtom).get('!s')).toEqual(new Set(['!a']));
  });
});
