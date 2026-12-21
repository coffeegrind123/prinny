import { createContext, useContext } from 'react';
import { SentPreviewLink } from '../../utils/linkPreviews';

/**
 * The links each message of a back-to-back run draws, by event id.
 *
 * Only the timeline provides it, because only there does "back to back" mean
 * anything. Everywhere else (threads, search, pins) a message draws its own.
 */
const LinkRunContext = createContext<ReadonlyMap<string, SentPreviewLink[]>>(new Map());

export const LinkRunProvider = LinkRunContext.Provider;

export const useLinkRun = (eventId: string | undefined): SentPreviewLink[] | undefined => {
  const runs = useContext(LinkRunContext);
  return eventId ? runs.get(eventId) : undefined;
};
