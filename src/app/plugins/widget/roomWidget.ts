import { MatrixClient } from 'matrix-js-sdk';
import parse from 'html-dom-parser';
import { isTag, isText } from 'domhandler';

/** The state event type widgets are written with: Element's, which every client reads. */
export const WIDGET_STATE_TYPE = 'im.vector.modular.widgets';

/** Adds a custom widget to a room. The URL must already have passed `checkWidgetUrl`. */
export const addRoomWidget = async (
  mx: MatrixClient,
  roomId: string,
  url: string,
  name: string,
): Promise<void> => {
  const id = `prinny-${Date.now()}`;
  await mx.sendStateEvent(
    roomId,
    WIDGET_STATE_TYPE as never,
    {
      type: 'customwidget',
      url,
      name: name || 'Widget',
      creatorUserId: mx.getSafeUserId(),
    } as never,
    id,
  );
};

export type WidgetUrlInput = { url: string } | { error: string };

/**
 * Reads what was given to /addwidget: a URL, or an `<iframe>` embed code as
 * sites hand out for embedding, whose `src` is the URL.
 */
export const readWidgetUrlInput = (input: string): WidgetUrlInput => {
  const trimmed = input.trim();
  if (trimmed === '') {
    return { error: 'Give a widget URL or embed code.' };
  }

  if (!trimmed.toLowerCase().startsWith('<iframe')) {
    return { url: trimmed };
  }

  // Parsed, never rendered: nothing in it loads or runs.
  const nodes = parse(trimmed).filter((node) => !(isText(node) && node.data.trim() === ''));
  const iframe = nodes[0];
  if (nodes.length !== 1 || !isTag(iframe) || iframe.name !== 'iframe') {
    return { error: 'The embed code should be a single <iframe>.' };
  }

  const src = iframe.attribs.src?.trim();
  if (!src) {
    return { error: 'The <iframe> has no src attribute.' };
  }
  return { url: src };
};
