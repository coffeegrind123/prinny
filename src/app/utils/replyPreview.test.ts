import { describe, expect, it } from 'vitest';
import type { Room } from 'matrix-js-sdk';
import { replyPreviewText } from './replyPreview';

const room = {
  getMember: (userId: string) =>
    userId === '@alice:x.org' ? { name: 'Alice', rawDisplayName: 'Alice' } : null,
} as unknown as Room;

describe('replyPreviewText', () => {
  it('names a mention instead of showing the user ID', () => {
    const html = 'hi <a href="https://matrix.to/#/@alice:x.org">Alice</a>, look';
    expect(replyPreviewText(room, 'hi @alice:x.org, look', html)).toBe('hi @Alice, look');
  });

  it('names a matrix: URI mention too', () => {
    const html = 'hi <a href="matrix:u/alice:x.org">x</a>';
    expect(replyPreviewText(room, 'hi alice', html)).toBe('hi @Alice');
  });

  it('falls back to the local part for someone not in the room', () => {
    const html = 'hi <a href="https://matrix.to/#/@bob:x.org">Bob</a>';
    expect(replyPreviewText(room, 'hi @bob:x.org', html)).toBe('hi @bob');
  });

  it('uses image alt text and turns line breaks into spaces', () => {
    const html = 'a<br>b <img src="mxc://x/y" alt=":cat:">';
    expect(replyPreviewText(room, 'a\nb :cat:', html)).toBe('a b :cat:');
  });

  it('drops the reply fallback of a reply', () => {
    const html = '<mx-reply><blockquote>old</blockquote></mx-reply>new';
    expect(replyPreviewText(room, '> <@a:x.org> old\n\nnew', html)).toBe('new');
  });

  it('uses the plain body when there is no formatted one', () => {
    expect(replyPreviewText(room, '> <@a:x.org> old\n\nnew', undefined)).toBe('new');
  });
});
