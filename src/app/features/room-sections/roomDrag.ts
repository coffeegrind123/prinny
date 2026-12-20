import { DragEvent } from 'react';
import { SectionTag } from '../../utils/roomSections';

/**
 * What is being dragged in the room list, for the section drop targets. Kept in a module slot
 * because `dataTransfer` cannot be read during `dragover` in every browser (the same reason
 * as `SortableRoomNavItem`), and the list is virtualized, so the source row can unmount
 * mid-drag and never fire `dragend`: window listeners clear the slot too.
 */
export type ListDrag = { kind: 'room'; roomId: string } | { kind: 'section'; tag: SectionTag };

let active: ListDrag | undefined;

const END_EVENTS = ['drop', 'dragend', 'pointerdown'] as const;

const clear = () => {
  active = undefined;
  END_EVENTS.forEach((type) => window.removeEventListener(type, clear));
};

export const startListDrag = (drag: ListDrag) => {
  clear();
  active = drag;
  // `drop` bubbles to window after the target's React handler has read the slot.
  END_EVENTS.forEach((type) => window.addEventListener(type, clear));
};

export const getListDrag = (): ListDrag | undefined => active;

export const endListDrag = clear;

/** Starts a room drag from any room row; sets the data a native drop elsewhere would see. */
export const startRoomDrag = (evt: DragEvent<HTMLElement>, roomId: string) => {
  startListDrag({ kind: 'room', roomId });
  evt.dataTransfer.effectAllowed = 'move';
  evt.dataTransfer.setData('text/plain', roomId);
};
