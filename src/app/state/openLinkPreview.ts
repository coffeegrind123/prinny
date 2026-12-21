import { atom } from 'jotai';

/**
 * Tiles whose card is open under their grid, by `dismissedUrlPreviewKey`.
 *
 * Not component state: a grid spanning several messages is drawn by the last
 * one, so it is mounted again under the next message that joins the run.
 */
export const openLinkPreviewsAtom = atom<ReadonlySet<string>>(new Set<string>());
