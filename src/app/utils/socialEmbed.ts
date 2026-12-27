import { isTwitterGifUrl, parseTenorGif, isAnimatedImageUrl } from './animatedMedia';
import { isWebUrl } from './safeUrl';
import { fetchEmbedJson, sharedRequest } from './embedFetch';
import { isTauri } from './desktop-notifications';
import { fxTweetToVx } from './fxtwitter';
import {
  Rule34Post,
  fetchRule34Post,
  getRule34PostId,
  rule34TagSummary,
  rule34PostPageUrl,
} from './rule34';
import { RedditHomeserverRoute, RedditPost, fetchRedditPost, getRedditTarget } from './reddit';

/**
 * Recognising and fetching the social posts this client renders inline.
 *
 * Two callers need exactly the same answers and used to have separate copies
 * of half of them: `UrlPreviewCard`, which renders one post as a card, and the
 * room media scan, which has to know which links in a room's history carry
 * pictures. The parsers, the endpoints and the "which of these fields is the
 * media" reading of each API's response live here so the card and the gallery
 * cannot disagree about what a link contains.
 *
 * Everything here is a *rich post* embed — a message whose link is a Twitter,
 * Bluesky, Rule34 or Reddit post, and whose pictures are the post's own. Homeserver
 * `og:image` link previews are deliberately not in scope: a site's meta-card
 * image is furniture (a logo, a stock hero, an article's header) that nobody
 * sent and nobody goes looking for later, so folding those into a room's
 * gallery would bury the actual photos under them.
 *
 * The transport — retries, the in-flight cache, what is worth asking twice for
 * — is shared with any other embed provider and lives in `embedFetch.ts`. What
 * differs per provider, and therefore stays here, is how to read its answer.
 */

export type SocialEmbedProvider = 'twitter' | 'bluesky' | 'rule34' | 'reddit';

/**
 * What to call each provider in the interface.
 *
 * A record rather than a ternary at each site: there were two of those in the
 * media feed alone, both reading `provider === 'twitter' ? 'Twitter' :
 * 'Bluesky'`, which silently labelled a third provider's media as Bluesky the
 * moment one existed. An exhaustive record cannot do that — a missing key is a
 * type error.
 */
export const SOCIAL_EMBED_PROVIDER_LABEL: Record<SocialEmbedProvider, string> = {
  twitter: 'Twitter',
  bluesky: 'Bluesky',
  rule34: 'Rule34',
  reddit: 'Reddit',
};

export type SocialEmbedMediaType = 'image' | 'video';

export type SocialEmbedMedia = {
  /** Direct https URL of the media itself. */
  url: string;
  type: SocialEmbedMediaType;
  /**
   * A still for the media, when the provider gave one. Required for anything
   * that cannot be drawn without playing it (HLS), useful everywhere else.
   */
  thumbnailUrl?: string;
  /** True for a looping, silent clip — Twitter GIF surrogates, Tenor links. */
  gif: boolean;
  /**
   * True when `url` is an HLS playlist rather than a file a `<video src>` can
   * take. Bluesky serves every video this way.
   */
  hls: boolean;
  width?: number;
  height?: number;
  /** Milliseconds, when the provider reported a duration. */
  duration?: number;
  /** The author's own alt text, when they wrote any. */
  alt?: string;
  mimeType?: string;
  /**
   * Set when `url` is the homeserver's re-hosted copy rather than the
   * provider's file — a Reddit picture on the web build, which arrives through
   * the homeserver's URL preview (see `reddit.ts`). Downloads go by this.
   */
  mxcUrl?: string;
};

export type SocialEmbedPost = {
  provider: SocialEmbedProvider;
  /** The link as it appeared in the message. */
  url: string;
  /** Stable per post, so two links to the same post are one entry. */
  id: string;
  authorName?: string;
  authorHandle?: string;
  text?: string;
  media: SocialEmbedMedia[];
};

/* -------------------------------------------------------------------------- */
/* URL recognition                                                            */
/* -------------------------------------------------------------------------- */

const TWITTER_STATUS_REG =
  /^https?:\/\/(?:[\w-]+\.)?(?:twitter\.com|x\.com|nitter\.[\w.-]+|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/(?:i\/web\/status|\w+\/status)\/(\d+)/;

export function getTwitterId(url: string): string | null {
  const m = url.match(TWITTER_STATUS_REG);
  return m ? m[1] : null;
}

// Bluesky post URLs: https://bsky.app/profile/{handle-or-did}/post/{rkey}
// Also accept the AT-protocol-friendly bsky URL shapes used by clients.
const BSKY_POST_REG =
  /^https?:\/\/(?:bsky\.app|cbsky\.app|psky\.app|deer\.social)\/profile\/([^/?#]+)\/post\/([^/?#]+)/;

export function getBskyPostInfo(url: string): { actor: string; rkey: string } | null {
  const m = url.match(BSKY_POST_REG);
  if (!m) return null;
  return { actor: m[1], rkey: m[2] };
}

// Bluesky PROFILE urls: https://bsky.app/profile/{handle-or-did}, with no
// trailing /post/{rkey}. Previously only post URLs were recognised, so a bare
// profile link rendered no card at all.
export function getBskyProfileActor(url: string): string | null {
  const m = url.match(
    /^https?:\/\/(?:bsky\.app|cbsky\.app|psky\.app|deer\.social)\/profile\/([^/?#]+)\/?(?:[?#].*)?$/,
  );
  return m ? m[1] : null;
}

/** Which provider — if any — owns this link. Cheap; no network. */
export const socialEmbedProvider = (url: string): SocialEmbedProvider | undefined => {
  if (getTwitterId(url)) return 'twitter';
  if (getBskyPostInfo(url)) return 'bluesky';
  if (getRule34PostId(url)) return 'rule34';
  if (getRedditTarget(url)) return 'reddit';
  return undefined;
};

/* -------------------------------------------------------------------------- */
/* Fetching                                                                    */
/* -------------------------------------------------------------------------- */

export const BSKY_API = 'https://public.api.bsky.app';
const FX_API = 'https://api.fxtwitter.com/status';

export function resolveBskyDid(actor: string): Promise<string> {
  if (actor.startsWith('did:')) return Promise.resolve(actor);
  return sharedRequest(`bsky:did:${actor}`, async () => {
    const data = await fetchEmbedJson(
      'resolveHandle',
      `${BSKY_API}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(actor)}`,
    );
    if (typeof data?.did !== 'string') throw new Error('resolveHandle: no did');
    return data.did as string;
  });
}

export function fetchBskyPost(actor: string, rkey: string): Promise<any> {
  return sharedRequest(`bsky:post:${actor}/${rkey}`, async () => {
    const did = await resolveBskyDid(actor);
    const uri = `at://${did}/app.bsky.feed.post/${rkey}`;
    return fetchEmbedJson(
      'getPostThread',
      `${BSKY_API}/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}&depth=0&parentHeight=0`,
    );
  });
}

export function fetchBskyProfile(actor: string): Promise<any> {
  return sharedRequest(`bsky:profile:${actor}`, () =>
    fetchEmbedJson(
      'getProfile',
      `${BSKY_API}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`,
    ),
  );
}

/** vxtwitter through the shell's HTTP client. See `fetch_vx_tweet` in the shell. */
const fetchVxTweetInShell = async (id: string): Promise<any> => {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('fetch_vx_tweet', { id });
};

/**
 * One tweet, always in the vxtwitter response shape.
 *
 * api.vxtwitter.com now answers every browser User-Agent with a Cloudflare
 * challenge, so the page cannot read it at all (see `fxtwitter.ts`). In the
 * shell it is asked through `fetch_vx_tweet`, which sends a non-browser UA;
 * everywhere else, and when that fails, the answer comes from api.fxtwitter.com
 * and is converted.
 */
export function fetchVxTweet(id: string): Promise<any> {
  return sharedRequest(`twitter:${id}`, async () => {
    if (isTauri()) {
      try {
        return await fetchVxTweetInShell(id);
      } catch (err) {
        console.warn('[embed-fetch] vxtwitter via shell failed, trying fxtwitter', {
          id,
          error: String(err),
        });
      }
    }
    return fxTweetToVx(await fetchEmbedJson('fxtwitter', `${FX_API}/${encodeURIComponent(id)}`));
  });
}

/* -------------------------------------------------------------------------- */
/* Response → media                                                            */
/* -------------------------------------------------------------------------- */

const webUrl = (value: unknown): string | undefined => (isWebUrl(value) ? value : undefined);

const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

const positive = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;

/**
 * Twitter stores an uploaded GIF as a silent MP4, so a GIF and a video are the
 * same media kind on the wire and only the presentation differs.
 *
 * `type` alone cannot make that call. vxtwitter's documented API shape reports
 * a GIF as `"video"` (its own api.md example labels a Jurassic Park GIF that
 * way) while newer builds emit `"gif"`, so keying off `type === 'gif'` alone
 * silently misclassifies every GIF served by an instance on the documented
 * shape. The URL is the reliable discriminator: Twitter serves GIF surrogates
 * from `/tweet_video/` and real videos from `/ext_tw_video/` or
 * `/amplify_video/`. `duration_millis === 0` is kept as a third signal because
 * vxtwitter documents it as the GIF marker.
 */
export const isVxGifMedia = (m: {
  type?: string;
  url?: string;
  duration_millis?: number;
}): boolean => m.type === 'gif' || isTwitterGifUrl(m.url) || m.duration_millis === 0;

/** Normalise a vxtwitter response into this module's media shape. */
export const vxTweetMedia = (data: any): SocialEmbedMedia[] => {
  const all = Array.isArray(data?.media_extended) ? data.media_extended : [];
  const media: SocialEmbedMedia[] = [];

  all.forEach((m: any) => {
    const url = webUrl(m?.url);
    if (!url) return;
    const isImage = m?.type === 'image' || m?.type === 'photo';
    const gif = !isImage && isVxGifMedia(m);
    media.push({
      url,
      type: isImage ? 'image' : 'video',
      thumbnailUrl: webUrl(m?.thumbnail_url),
      gif,
      hls: false,
      width: positive(m?.size?.width),
      height: positive(m?.size?.height),
      duration: isImage ? undefined : positive(m?.duration_millis),
      alt: typeof m?.altText === 'string' ? m.altText : undefined,
      mimeType: isImage ? undefined : 'video/mp4',
    });
  });

  return media;
};

/**
 * The tweet a quote tweet quotes, or undefined for an ordinary tweet.
 *
 * vxtwitter resolves the quote server-side and nests the full tweet object
 * under `qrt` (same shape as the top level, one level deep — its own `qrt` is
 * always null); `qrtURL` alone is the id with nothing to draw. A `qrt` whose
 * id is the parent's own is rejected so a malformed response cannot recurse.
 */
export const vxQuotedTweet = (data: any): any | undefined => {
  const qrt = data?.qrt;
  if (!qrt || typeof qrt !== 'object' || Array.isArray(qrt)) return undefined;
  if (qrt.tweetID !== undefined && qrt.tweetID === data?.tweetID) return undefined;
  return qrt;
};

/** The tweet a quote tweet quotes, in the shape the card draws. */
export const vxQuotedPost = (data: any): QuotedPost | undefined => {
  const qrt = vxQuotedTweet(data);
  return (
    qrt && {
      authorName: str(qrt.user_name) || str(qrt.user_screen_name),
      authorHandle: str(qrt.user_screen_name),
      url: webUrl(qrt.tweetURL),
      text: str(qrt.text),
      media: vxTweetMedia(qrt),
    }
  );
};

/**
 * `text` without the trailing link to the tweet it quotes.
 *
 * vxtwitter expands the quote's t.co link to `https://x.com/<user>/status/<id>`
 * and leaves it at the end of the text. With the quote drawn inline that link
 * is a duplicate, so it goes — the same thing X's own client does. Only a
 * trailing link whose status id is the quoted one is removed; a link to the
 * same tweet mid-sentence is the author's words and stays.
 */
export const stripVxQuoteLink = (text: string, quotedId: unknown): string => {
  if (typeof quotedId !== 'string' || !/^\d+$/.test(quotedId)) return text;
  const trailing = new RegExp(
    `\\s*https?:\\/\\/(?:[\\w-]+\\.)?(?:twitter\\.com|x\\.com)\\/(?:i\\/web\\/status|i\\/status|\\w+\\/status)\\/${quotedId}(?:[/?#]\\S*)?\\s*$`,
  );
  return text.replace(trailing, '');
};

/** A picture in a Bluesky post, whichever embed it came in. */
export type BskyImage = {
  thumb?: string;
  fullsize: string;
  alt?: string;
  width?: number;
  height?: number;
};

/**
 * The pictures of a Bluesky embed view, its own or, beside a quote, under `media`:
 *
 *   images#view    images[]  { thumb, fullsize }        up to four
 *   gallery#view   items[]   { thumbnail, fullsize }    more; other kinds may join
 */
export const bskyEmbedImages = (embed: any): BskyImage[] => {
  const lists = [embed?.images, embed?.items, embed?.media?.images, embed?.media?.items];
  const views: any[] = lists.find(Array.isArray) ?? [];
  return views.flatMap((view) => {
    const thumb = webUrl(view?.thumb) ?? webUrl(view?.thumbnail);
    const fullsize = webUrl(view?.fullsize) ?? thumb;
    if (!fullsize) {
      return [];
    }
    return {
      thumb,
      fullsize,
      alt: str(view.alt) || undefined,
      width: positive(view.aspectRatio?.width),
      height: positive(view.aspectRatio?.height),
    };
  });
};

/**
 * Normalise a Bluesky post's embed view into this module's media shape.
 *
 * Handles the embed views a post's pictures can arrive in (`bskyEmbedImages`), the
 * same nested under `recordWithMedia#view`, and `video#view`
 * (always an HLS playlist). `external#view` is included only when it is
 * actually a picture the author chose to post — a Tenor GIF or another
 * animated image — and not when it is a link card, which is the site-meta
 * furniture this gallery deliberately leaves out.
 */
const bskyEmbedMedia = (view: any): SocialEmbedMedia[] => {
  const embed = view ?? {};
  const media: SocialEmbedMedia[] = [];

  bskyEmbedImages(embed).forEach(({ thumb, fullsize, alt, width, height }) =>
    media.push({
      url: fullsize,
      type: 'image',
      thumbnailUrl: thumb,
      gif: false,
      hls: false,
      width,
      height,
      alt,
    }),
  );

  const videoView =
    embed.$type === 'app.bsky.embed.video#view'
      ? embed
      : embed.media?.$type === 'app.bsky.embed.video#view'
        ? embed.media
        : null;
  const playlist = webUrl(videoView?.playlist);
  if (playlist) {
    media.push({
      url: playlist,
      type: 'video',
      thumbnailUrl: webUrl(videoView?.thumbnail),
      gif: false,
      hls: true,
      width: positive(videoView?.aspectRatio?.width),
      height: positive(videoView?.aspectRatio?.height),
      alt: typeof videoView?.alt === 'string' && videoView.alt ? videoView.alt : undefined,
    });
  }

  const externalView =
    embed.$type === 'app.bsky.embed.external#view'
      ? embed.external
      : embed.media?.$type === 'app.bsky.embed.external#view'
        ? embed.media.external
        : null;
  if (externalView) {
    // A GIF posted on Bluesky is not a media embed at all — it is an external
    // link embed whose `uri` is the Tenor GIF, so this is the *only* way one
    // reaches the gallery. Prefer Tenor's own video renditions (tens of KB
    // against megabytes for the GIF the uri points at).
    const tenor = parseTenorGif(externalView.uri);
    if (tenor) {
      const best = tenor.sources[tenor.sources.length - 1];
      media.push({
        url: best.src,
        type: 'video',
        thumbnailUrl: webUrl(externalView.thumb),
        gif: true,
        hls: false,
        width: positive(tenor.width),
        height: positive(tenor.height),
        mimeType: best.type,
      });
    } else if (isAnimatedImageUrl(externalView.uri) && webUrl(externalView.uri)) {
      media.push({
        url: externalView.uri,
        type: 'image',
        thumbnailUrl: webUrl(externalView.thumb),
        gif: true,
        hls: false,
        alt: typeof externalView.title === 'string' ? externalView.title : undefined,
      });
    }
    // Anything else here is a link card. Left out on purpose — see the note at
    // the top of this file.
  }

  return media;
};

export const bskyPostMedia = (data: any): SocialEmbedMedia[] =>
  bskyEmbedMedia(data?.thread?.post?.embed);

/** A post quoted by another, as the card draws it. */
export type QuotedPost = {
  /** The network says there was one and will not show it: deleted, blocked or detached. */
  unavailable?: true;
  authorName?: string;
  authorHandle?: string;
  url?: string;
  text?: string;
  media: SocialEmbedMedia[];
};

const BSKY_RECORD = 'app.bsky.embed.record';
const BSKY_GONE = ['viewNotFound', 'viewBlocked', 'viewDetached'].map(
  (kind) => `${BSKY_RECORD}#${kind}`,
);

/** `at://<did>/app.bsky.feed.post/<rkey>` as the post's page. */
const bskyPostUrl = (uri: unknown, handle: unknown): string | undefined => {
  const rkey =
    typeof uri === 'string'
      ? /^at:\/\/[^/]+\/app\.bsky\.feed\.post\/([\w.~:-]+)$/.exec(uri)?.[1]
      : undefined;
  return rkey && typeof handle === 'string'
    ? webUrl(`https://bsky.app/profile/${encodeURIComponent(handle)}/post/${rkey}`)
    : undefined;
};

/**
 * The post a Bluesky post quotes, or undefined when it quotes none. The same
 * embed also carries feeds, lists and starter packs, which are not quotes.
 *
 *   record#view            embed.record          the quote alone
 *   recordWithMedia#view   embed.record.record   beside the post's own media
 */
export const bskyQuotedPost = (data: any): QuotedPost | undefined => {
  const embed = data?.thread?.post?.embed;
  const record =
    embed?.$type === `${BSKY_RECORD}WithMedia#view` ? embed.record?.record : embed?.record;
  if (BSKY_GONE.includes(record?.$type)) {
    return { unavailable: true, media: [] };
  }
  if (record?.$type !== `${BSKY_RECORD}#viewRecord`) {
    return undefined;
  }

  const { author, value } = record;
  const quotedEmbed = Array.isArray(record.embeds) ? record.embeds[0] : undefined;
  const linkTitle = (quotedEmbed?.external ?? quotedEmbed?.media?.external)?.title;
  return {
    authorName: str(author?.displayName) || str(author?.handle),
    authorHandle: str(author?.handle),
    url: bskyPostUrl(record.uri, author?.handle),
    text: str(value?.text) || str(linkTitle),
    media: bskyEmbedMedia(quotedEmbed),
  };
};

/**
 * A Rule34 post as this module's media shape — always exactly one entry.
 *
 * A booru post *is* one file, so unlike a tweet or a Bluesky post there is no
 * "which of these is the media" question to answer. What does need deciding is
 * the *kind*, because three of them need mutually exclusive treatment and the
 * response carries no type field at all — see `rule34FileKind`.
 *
 * `url` is the original file, never the site's downscaled sample. It is what
 * the viewer opens, what the media feed lists, and — because `url` is the key
 * the card and the gallery match a clicked picture on — it must be the same
 * value in both places. The card renders the sample *inline* and still hands
 * this URL to the feed; that asymmetry is deliberate and lives in the card.
 */
export const rule34PostMedia = (post: Rule34Post): SocialEmbedMedia[] => {
  const alt = rule34TagSummary(post.tags) || undefined;

  if (post.kind === 'video') {
    return [
      {
        url: post.fileUrl,
        type: 'video',
        thumbnailUrl: post.previewUrl,
        // A real video with sound, not a GIF surrogate: it gets controls and
        // does not autoplay. Rule34 stores animation it transcoded as `.mp4`
        // and animation it did not as `.gif`, so there is no `/tweet_video/`
        // -style ambiguity to resolve here.
        gif: false,
        hls: false,
        width: post.width,
        height: post.height,
        alt,
        mimeType: post.mimeType,
      },
    ];
  }

  return [
    {
      url: post.fileUrl,
      type: 'image',
      thumbnailUrl: post.previewUrl,
      gif: post.kind === 'gif',
      hls: false,
      width: post.width,
      height: post.height,
      alt,
      mimeType: post.mimeType,
    },
  ];
};

/**
 * A Reddit post as this module's media shape, in the post's own order.
 *
 * The kinds map onto the two flags the card and the feed already branch on:
 * a `clip` is Reddit's silent looping MP4 standing in for a GIF (`gif`), and a
 * `video` is a real one with controls. A video's `url` is its best muxed MP4
 * when Reddit made one and its HLS playlist otherwise, so `hls` is read off
 * which of the two it is rather than assumed.
 */
export const redditPostMedia = (post: RedditPost): SocialEmbedMedia[] =>
  post.media.map((m) => {
    const isVideo = m.kind === 'video' || m.kind === 'clip';
    const hls = isVideo && m.url === m.hlsUrl;
    return {
      url: m.url,
      type: isVideo ? 'video' : 'image',
      thumbnailUrl: m.thumbnailUrl,
      gif: m.kind === 'gif' || m.kind === 'clip',
      hls,
      width: m.width,
      height: m.height,
      duration: m.durationSecs !== undefined ? m.durationSecs * 1000 : undefined,
      alt: m.caption ?? post.title,
      mimeType: isVideo && !hls ? 'video/mp4' : m.mimeType,
      mxcUrl: m.mxcUrl,
    };
  });

/* -------------------------------------------------------------------------- */
/* Resolution, with a cache                                                    */
/* -------------------------------------------------------------------------- */

export type SocialEmbedOptions = {
  /** `useVxTwitter`. Off means the Twitter API is never contacted. */
  twitter: boolean;
  /** `useBlueskyEmbeds`. Off means the Bluesky API is never contacted. */
  bluesky: boolean;
  /** `useRule34Embeds`. Off means api.rule34.xxx is never contacted. */
  rule34: boolean;
  /** `useRedditEmbeds`. Off means neither Reddit nor vxreddit is contacted. */
  reddit: boolean;
  /**
   * The web build's way to vxreddit when the browser will not send the
   * crawler User-Agent itself (see `reddit.ts`). Unused inside the shell.
   */
  redditHomeserver?: RedditHomeserverRoute;
};

/**
 * One in-flight-or-settled promise per post, for the lifetime of the page.
 *
 * The media scan walks history repeatedly (every `loadMore`, and again when a
 * limited sync restarts the timeline), and the same link is often posted more
 * than once. Without this, each pass would re-hit vxtwitter and the Bluesky
 * API for links it has already resolved.
 *
 * A resolved `undefined` — a post that exists and has no pictures in it — is
 * cached like any other answer. A **failure** is not: it is dropped from the
 * cache so the next pass can ask again, because the request layer above only
 * gives up after three attempts and a network that was down for those is not
 * down for the rest of the session. Caching it made one bad moment permanently
 * remove that post's images from the gallery.
 */
const postCache = new Map<string, Promise<SocialEmbedPost | undefined>>();

const cacheKey = (provider: SocialEmbedProvider, id: string): string => `${provider}:${id}`;

/**
 * A vxtwitter response as this module's post shape, or undefined when the
 * tweet carries no media.
 *
 * Exported because `UrlPreviewCard` fetches the very same endpoint itself to
 * draw the card, and a click on one of the pictures in that card has to name
 * the entry the media scan produced for it. Building the post through this
 * function rather than by hand at the call site is what makes the two agree:
 * the order of `media` decides the gallery key of every picture in the post
 * (`embedMediaItems`), so a card that normalised its own copy differently
 * would open the feed on the wrong photo.
 *
 * A quote tweet's media is the quoting tweet's own followed by the quoted
 * tweet's, in the order the card draws them. The quoted media is what the
 * reader sees in the card, so it belongs in the gallery too — and a text-only
 * quote of a picture would otherwise be missing from it entirely.
 */
export const vxTweetToPost = (url: string, id: string, data: any): SocialEmbedPost | undefined => {
  const media = [...vxTweetMedia(data), ...vxTweetMedia(vxQuotedTweet(data))];
  if (media.length === 0) return undefined;
  return {
    provider: 'twitter',
    url,
    id,
    authorName: typeof data?.user_name === 'string' ? data.user_name : undefined,
    authorHandle: typeof data?.user_screen_name === 'string' ? data.user_screen_name : undefined,
    text:
      typeof data?.text === 'string'
        ? stripVxQuoteLink(data.text, vxQuotedTweet(data)?.tweetID)
        : undefined,
    media,
  };
};

/** A Bluesky `getPostThread` response as this module's post shape. See above. */
export const bskyThreadToPost = (
  url: string,
  actor: string,
  rkey: string,
  data: any,
): SocialEmbedPost | undefined => {
  const media = [...bskyPostMedia(data), ...(bskyQuotedPost(data)?.media ?? [])];
  if (media.length === 0) return undefined;
  const author = data?.thread?.post?.author;
  const record = data?.thread?.post?.record;
  return {
    provider: 'bluesky',
    url,
    id: `${actor}/${rkey}`,
    authorName: typeof author?.displayName === 'string' ? author.displayName : undefined,
    authorHandle: typeof author?.handle === 'string' ? author.handle : undefined,
    text: typeof record?.text === 'string' ? record.text : undefined,
    media,
  };
};

/**
 * A Rule34 post as this module's post shape. See `vxTweetToPost` above for why
 * the card builds its entry through this function rather than by hand.
 *
 * `authorName` is the *uploader*, which on a booru is not the artist — the
 * artist is a tag, and telling which tag it is needs one API request per tag
 * (see `rule34.ts`), so this client does not claim to know. `authorHandle` is
 * left unset for the same reason: the uploader has a site account name, not an
 * `@handle`, and rendering one as the other would be a small lie repeated on
 * every entry.
 *
 * `text` is a bounded tag line rather than the whole tag list. It becomes the
 * gallery entry's caption, and a post carries well over a hundred tags.
 */
export const rule34ToPost = (url: string, post: Rule34Post): SocialEmbedPost | undefined => {
  const media = rule34PostMedia(post);
  if (media.length === 0) return undefined;
  return {
    provider: 'rule34',
    // The link as it appeared, so the card's own "open the original" matches
    // what the sender wrote — search parameters and all.
    url: isWebUrl(url) ? url : rule34PostPageUrl(post.id),
    id: post.id,
    authorName: post.owner,
    text: rule34TagSummary(post.tags) || undefined,
    media,
  };
};

/**
 * A Reddit post as this module's post shape. See `vxTweetToPost` for why the
 * card builds its entry through this function rather than by hand.
 *
 * `authorName` carries Reddit's own `u/` prefix rather than posing as an
 * `@handle`, the way `rule34ToPost` keeps a booru uploader distinct from one.
 */
export const redditToPost = (url: string, post: RedditPost): SocialEmbedPost | undefined => {
  const media = redditPostMedia(post);
  if (media.length === 0) return undefined;
  return {
    provider: 'reddit',
    url: isWebUrl(url) ? url : post.permalink,
    id: post.id,
    authorName: post.author ? `u/${post.author}` : `r/${post.subreddit}`,
    text: post.title,
    media,
  };
};

const resolveTwitter = async (url: string, id: string): Promise<SocialEmbedPost | undefined> =>
  vxTweetToPost(url, id, await fetchVxTweet(id));

const resolveBluesky = async (
  url: string,
  actor: string,
  rkey: string,
): Promise<SocialEmbedPost | undefined> =>
  bskyThreadToPost(url, actor, rkey, await fetchBskyPost(actor, rkey));

const resolveRule34 = async (url: string, id: string): Promise<SocialEmbedPost | undefined> =>
  rule34ToPost(url, await fetchRule34Post(id));

/**
 * The pictures behind one link, or undefined when there are none to have.
 *
 * Returns undefined without touching the network when the link is not a
 * recognised post, or when the setting that governs its provider is off. That
 * gate is the same one `UrlPreviewCard` applies and it is not cosmetic:
 * resolving one of these links discloses the reader's IP to a host the message
 * *sender* picked, and tells that sender when their message was read.
 */
export const resolveSocialEmbed = (
  url: string,
  options: SocialEmbedOptions,
): Promise<SocialEmbedPost | undefined> => {
  const twitterId = getTwitterId(url);
  if (twitterId) {
    if (!options.twitter) return Promise.resolve(undefined);
    const key = cacheKey('twitter', twitterId);
    const cached = postCache.get(key);
    if (cached) return cached;
    const pending = resolveTwitter(url, twitterId).catch(() => {
      postCache.delete(key);
      return undefined;
    });
    postCache.set(key, pending);
    return pending;
  }

  const bskyPost = getBskyPostInfo(url);
  if (bskyPost) {
    if (!options.bluesky) return Promise.resolve(undefined);
    const key = cacheKey('bluesky', `${bskyPost.actor}/${bskyPost.rkey}`);
    const cached = postCache.get(key);
    if (cached) return cached;
    const pending = resolveBluesky(url, bskyPost.actor, bskyPost.rkey).catch(() => {
      postCache.delete(key);
      return undefined;
    });
    postCache.set(key, pending);
    return pending;
  }

  const rule34Id = getRule34PostId(url);
  if (rule34Id) {
    if (!options.rule34) return Promise.resolve(undefined);
    const key = cacheKey('rule34', rule34Id);
    const cached = postCache.get(key);
    if (cached) return cached;
    const pending = resolveRule34(url, rule34Id).catch(() => {
      postCache.delete(key);
      return undefined;
    });
    postCache.set(key, pending);
    return pending;
  }

  const redditTarget = getRedditTarget(url);
  if (redditTarget) {
    if (!options.reddit) return Promise.resolve(undefined);
    // Not through `postCache`: that keeps an answer for the page's lifetime,
    // and a Reddit video's MP4 URLs are signed for a few hours. `reddit.ts`
    // keeps its own cache that honours the expiry; this just adapts it.
    return fetchRedditPost(redditTarget, options.redditHomeserver)
      .then((post) => redditToPost(url, post))
      .catch(() => undefined);
  }

  return Promise.resolve(undefined);
};

/** True when at least one provider is enabled — i.e. scanning can find anything. */
export const socialEmbedsEnabled = (options: SocialEmbedOptions): boolean =>
  options.twitter || options.bluesky || options.rule34 || options.reddit;
