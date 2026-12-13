import { IContent, MsgType } from 'matrix-js-sdk';

const MEDIA_MSG_TYPES: string[] = [MsgType.Image, MsgType.Video, MsgType.Audio, MsgType.File];

export const isMediaMsgType = (msgtype: unknown): boolean =>
  typeof msgtype === 'string' && MEDIA_MSG_TYPES.includes(msgtype);

/** The file's name: `filename` when the sender set it, else `body` (older clients). */
export const getMediaFilename = (content: IContent): string | undefined => {
  if (typeof content.filename === 'string') {
    return content.filename;
  }
  return typeof content.body === 'string' ? content.body : undefined;
};

/** A media message has a caption when `body` is something other than the filename (Matrix 1.10). */
export const hasMediaCaption = (content: IContent): boolean =>
  typeof content.filename === 'string' && content.filename !== content.body;

/**
 * The content a media edit replaces the message with: everything the file needs stays, the
 * caption (and its formatting) is swapped. `filename` is kept or recorded so that `body` can
 * hold the caption; without a caption `body` is the filename again.
 */
export const withMediaCaption = (content: IContent, caption: string | undefined): IContent => {
  const filename = getMediaFilename(content);
  const next: IContent = { ...content, filename, body: caption ?? filename };
  delete next.format;
  delete next.formatted_body;
  delete next['m.relates_to'];
  delete next['m.mentions'];
  return next;
};
