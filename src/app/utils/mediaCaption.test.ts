import { describe, expect, it } from 'vitest';
import { MatrixClient, MatrixEvent, MsgType } from 'matrix-js-sdk';
import { canEditEvent } from './room';
import { getMediaFilename, hasMediaCaption, withMediaCaption } from './mediaCaption';

const me = '@me:example.org';
const mx = { getUserId: () => me } as unknown as MatrixClient;
const event = (sender: string, content: Record<string, unknown>) =>
  new MatrixEvent({ type: 'm.room.message', sender, event_id: '$e', content });

const image = {
  msgtype: MsgType.Image,
  filename: 'cat.png',
  body: 'a cat',
  format: 'org.matrix.custom.html',
  formatted_body: '<b>a cat</b>',
  url: 'mxc://example.org/cat',
  info: { mimetype: 'image/png', size: 10 },
  'm.relates_to': { 'm.in_reply_to': { event_id: '$other' } },
  'm.mentions': { user_ids: ['@a:example.org'] },
};

describe('editing media messages', () => {
  it.each([MsgType.Image, MsgType.Video, MsgType.Audio, MsgType.File])(
    'allows the sender to edit %s',
    (msgtype) => {
      expect(canEditEvent(mx, event(me, { ...image, msgtype }))).toBe(true);
    },
  );

  it('does not allow editing someone else’s media', () => {
    expect(canEditEvent(mx, event('@other:example.org', image))).toBe(false);
  });

  it('does not allow editing a media message that is an edit already', () => {
    const edit = { ...image, 'm.relates_to': { rel_type: 'm.replace', event_id: '$x' } };
    expect(canEditEvent(mx, event(me, edit))).toBe(false);
  });
});

describe('media captions', () => {
  it('a body that differs from the filename is a caption', () => {
    expect(hasMediaCaption(image)).toBe(true);
    expect(hasMediaCaption({ filename: 'cat.png', body: 'cat.png' })).toBe(false);
    expect(hasMediaCaption({ body: 'cat.png' })).toBe(false);
  });

  it('replaces the caption and keeps what the file needs', () => {
    const next = withMediaCaption(image, 'a dog');
    expect(next).toMatchObject({
      msgtype: MsgType.Image,
      filename: 'cat.png',
      body: 'a dog',
      url: 'mxc://example.org/cat',
      info: image.info,
    });
    expect(next).not.toHaveProperty('formatted_body');
    expect(next).not.toHaveProperty('format');
    expect(next).not.toHaveProperty('m.relates_to');
    expect(next).not.toHaveProperty('m.mentions');
  });

  it('without a caption the body is the filename again', () => {
    const next = withMediaCaption(image, undefined);
    expect(next.body).toBe('cat.png');
    expect(hasMediaCaption(next)).toBe(false);
  });

  it('records the filename of a message that had none, so a caption can be added', () => {
    const legacy = { msgtype: MsgType.Image, body: 'cat.png', url: 'mxc://example.org/cat' };
    expect(getMediaFilename(legacy)).toBe('cat.png');
    const next = withMediaCaption(legacy, 'a cat');
    expect(next).toMatchObject({ filename: 'cat.png', body: 'a cat' });
    expect(hasMediaCaption(next)).toBe(true);
  });
});
