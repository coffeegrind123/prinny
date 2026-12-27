import { describe, expect, it } from 'vitest';
import { bskyPostMedia, bskyQuotedPost, bskyThreadToPost, vxQuotedPost } from './socialEmbed';

const author = { handle: 'bob.example', displayName: 'Bob' };
const uri = 'at://did:plc:abc/app.bsky.feed.post/3kxyz';
const image = (name: string) => ({
  thumb: `https://cdn.example/${name}@small.jpg`,
  fullsize: `https://cdn.example/${name}.jpg`,
});
const images = (...names: string[]) => ({
  $type: 'app.bsky.embed.images#view',
  images: names.map(image),
});
const viewRecord = (embeds: unknown[] = []) => ({
  $type: 'app.bsky.embed.record#viewRecord',
  uri,
  author,
  value: { text: 'The quoted text' },
  embeds,
});
const thread = (embed: unknown) => ({
  thread: { post: { author: { handle: 'alice.example' }, record: { text: 'Look' }, embed } },
});
const quoting = (record: unknown) => thread({ $type: 'app.bsky.embed.record#view', record });

describe('bskyQuotedPost', () => {
  it('reads a quoted post', () => {
    expect(bskyQuotedPost(quoting(viewRecord()))).toEqual({
      authorName: 'Bob',
      authorHandle: 'bob.example',
      url: 'https://bsky.app/profile/bob.example/post/3kxyz',
      text: 'The quoted text',
      media: [],
    });
  });

  it('reads a quote that stands beside the post’s own pictures', () => {
    const data = thread({
      $type: 'app.bsky.embed.recordWithMedia#view',
      media: images('own'),
      record: { record: viewRecord([images('quoted')]) },
    });
    expect(bskyQuotedPost(data)?.media.map((m) => m.url)).toEqual([
      'https://cdn.example/quoted.jpg',
    ]);
    // The feed keys a picture by its place, so the post's own stay first.
    expect(bskyThreadToPost('u', 'alice.example', 'r', data)?.media.map((m) => m.url)).toEqual([
      'https://cdn.example/own.jpg',
      'https://cdn.example/quoted.jpg',
    ]);
  });

  it('falls back to the title of a link when the quoted post is only that', () => {
    const record = {
      ...viewRecord([
        { $type: 'app.bsky.embed.external#view', external: { uri: 'https://a.b', title: 'News' } },
      ]),
      value: { text: '' },
    };
    expect(bskyQuotedPost(quoting(record))?.text).toBe('News');
  });

  it.each(['viewNotFound', 'viewBlocked', 'viewDetached'])('says when it is gone: %s', (kind) => {
    expect(bskyQuotedPost(quoting({ $type: `app.bsky.embed.record#${kind}`, uri }))).toEqual({
      unavailable: true,
      media: [],
    });
  });

  it('is not a quote: no embed, a feed, or nonsense', () => {
    [
      thread(undefined),
      quoting({ $type: 'app.bsky.feed.defs#generatorView', displayName: 'Cats' }),
      quoting('nonsense'),
      quoting(null),
      {},
    ].forEach((data) => expect(bskyQuotedPost(data)).toBeUndefined());
  });

  it('links nowhere when the address is not a post’s', () => {
    expect(bskyQuotedPost(quoting({ ...viewRecord(), uri: 'javascript:x' }))?.url).toBeUndefined();
  });
});

describe('a Bluesky gallery', () => {
  const item = (name: string) => ({
    $type: 'app.bsky.embed.gallery#viewImage',
    thumbnail: `https://cdn.example/${name}@small.jpg`,
    fullsize: `https://cdn.example/${name}.jpg`,
    alt: name,
    aspectRatio: { width: 4, height: 3 },
  });
  const gallery = { $type: 'app.bsky.embed.gallery#view', items: ['a', 'b', 'c'].map(item) };
  const urls = ['a', 'b', 'c'].map((name) => `https://cdn.example/${name}.jpg`);

  it('gives its pictures, alone, beside a quote and inside one', () => {
    const beside = { $type: 'app.bsky.embed.recordWithMedia#view', media: gallery };
    [gallery, beside].forEach((embed) => {
      const media = bskyPostMedia(thread(embed));
      expect(media.map((m) => m.url)).toEqual(urls);
      expect(media[0]).toMatchObject({
        type: 'image',
        thumbnailUrl: 'https://cdn.example/a@small.jpg',
        alt: 'a',
        width: 4,
        height: 3,
      });
    });
    expect(bskyQuotedPost(quoting(viewRecord([gallery])))?.media).toHaveLength(3);
  });

  it('skips an item of a kind it does not know', () => {
    const mixed = { ...gallery, items: [item('a'), { $type: 'app.bsky.embed.gallery#viewHat' }] };
    expect(bskyPostMedia(thread(mixed))).toHaveLength(1);
  });
});

describe('vxQuotedPost', () => {
  it('reads a quoted tweet', () => {
    const media = [{ type: 'image', url: 'https://pbs.twimg.com/media/a.jpg' }];
    const qrt = {
      tweetID: '2',
      tweetURL: 'https://x.com/bob/status/2',
      text: 'Quoted',
      user_name: 'Bob',
      user_screen_name: 'bob',
      media_extended: media,
    };
    expect(vxQuotedPost({ tweetID: '1', qrt })).toMatchObject({
      authorName: 'Bob',
      authorHandle: 'bob',
      url: 'https://x.com/bob/status/2',
      text: 'Quoted',
      media: [{ url: 'https://pbs.twimg.com/media/a.jpg', type: 'image' }],
    });
    expect(vxQuotedPost({ tweetID: '1', qrt: null })).toBeUndefined();
  });
});
