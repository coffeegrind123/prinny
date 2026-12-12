import type { Room } from 'matrix-js-sdk';
import parse from 'html-dom-parser';
import { ChildNode, isTag, isText } from 'domhandler';
import { parseMentionUser } from '../plugins/matrix-uri';
import { getMxIdLocalPart } from './matrix';
import { getMemberDisplayName, trimReplyFromBody, trimReplyFromFormattedBody } from './room';

const textOf = (room: Room, node: ChildNode): string => {
  if (isText(node)) {
    return node.data;
  }
  if (!isTag(node)) {
    return '';
  }
  if (node.name === 'br') {
    return ' ';
  }
  if (node.name === 'img') {
    return node.attribs.alt ?? '';
  }
  if (node.name === 'a') {
    const userId = parseMentionUser(node.attribs.href ?? '');
    // A mention reads as the timeline shows it.
    if (userId) {
      return `@${getMemberDisplayName(room, userId) ?? getMxIdLocalPart(userId) ?? userId}`;
    }
  }
  return node.children.map((child) => textOf(room, child)).join('');
};

/**
 * The one line of text a reply preview shows for a message: its formatted body as plain text,
 * with mentions named by their current display name in the room (a mention's plain-text form is
 * the user ID), or its plain body when it has no formatted one. The reply fallback is dropped.
 */
export const replyPreviewText = (room: Room, body: string, formattedBody: unknown): string => {
  if (typeof formattedBody !== 'string') {
    return trimReplyFromBody(body);
  }
  return parse(trimReplyFromFormattedBody(formattedBody))
    .map((node) => textOf(room, node))
    .join('');
};
