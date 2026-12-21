import { useEffect, useState } from 'react';
import { IPreviewUrlResponse, MatrixClient } from 'matrix-js-sdk';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useYoutubeMeta } from '../../hooks/useYoutubeMeta';
import { useSetting } from '../../state/hooks/settings';
import { settingsAtom } from '../../state/settings';
import {
  isAlwaysAnimatedMimeType,
  isAnimatedImageUrl,
  mimeTypeFromUrl,
} from '../../utils/animatedMedia';
import { BundledPreviewKind } from '../../utils/bundledUrlPreviews';
import { isTauri } from '../../utils/desktop-notifications';
import { getHomeserverUrlPreview } from '../../utils/homeserverUrlPreview';
import { SentPreviewLink } from '../../utils/linkPreviews';
import { mxcUrlToHttp } from '../../utils/matrix';
import { usePipedInstance } from '../../utils/piped';
import { homeserverRoute } from '../../utils/reddit';
import { hostnameOrUndefined, isWebUrl } from '../../utils/safeUrl';
import {
  fetchBskyPost,
  fetchVxTweet,
  getBskyPostInfo,
  getTwitterId,
  resolveSocialEmbed,
  SocialEmbedOptions,
} from '../../utils/socialEmbed';
import { fetchOgPreview } from '../../utils/tauri-og-preview';
import { getTwitchTarget } from '../../utils/twitch';
import { getYoutubeVideoId, isYoutubeUrl } from '../../utils/youtube';
import { useBundledImage } from './useBundledImage';

export enum LinkTileKind {
  Link = 'link',
  Image = 'image',
  Gif = 'gif',
  Video = 'video',
  Audio = 'audio',
}

export enum LinkTileStatus {
  Loading = 'loading',
  Ready = 'ready',
  /** Nobody could say anything about the link. */
  Empty = 'empty',
}

export type LinkTile = {
  status: LinkTileStatus;
  kind: LinkTileKind;
  site: string;
  title?: string;
  image?: string;
  /** Tried when `image` fails to load. */
  imageFallback?: string;
};

type Summary = Partial<Pick<LinkTile, 'kind' | 'site' | 'title' | 'image' | 'imageFallback'>>;

const THUMBNAIL_PX = 512;
/** Declared this small, an og:image is a site icon and not a picture. */
const ICON_MAX_PX = 96;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const kindFromUrl = (url: string): LinkTileKind => {
  if (isYoutubeUrl(url) || getTwitchTarget(url)) return LinkTileKind.Video;
  const mimeType = mimeTypeFromUrl(url) ?? '';
  if (mimeType.startsWith('video/')) return LinkTileKind.Video;
  if (mimeType.startsWith('audio/')) return LinkTileKind.Audio;
  if (isAnimatedImageUrl(url) && isAlwaysAnimatedMimeType(mimeType)) return LinkTileKind.Gif;
  if (mimeType.startsWith('image/')) return LinkTileKind.Image;
  return LinkTileKind.Link;
};

const summaryFromPreview = (
  mx: MatrixClient,
  useAuthentication: boolean,
  preview: IPreviewUrlResponse,
): Summary => {
  const og = preview as Record<string, unknown>;
  const summary: Summary = { title: text(og['og:title']), site: text(og['og:site_name']) };
  if (text(og['og:type'])?.startsWith('video')) summary.kind = LinkTileKind.Video;

  const width = Number(og['og:image:width']) || 0;
  const height = Number(og['og:image:height']) || 0;
  const isIcon = width > 0 && height > 0 && width <= ICON_MAX_PX && height <= ICON_MAX_PX;
  const image = text(og['og:image']);
  if (!image || isIcon) return summary;

  if (isWebUrl(image)) {
    summary.image = image;
    return summary;
  }
  // A homeserver answers 400 for media it cannot thumbnail, so the original is
  // the fallback, as in UrlPreviewCard.
  summary.image =
    mxcUrlToHttp(mx, image, useAuthentication, THUMBNAIL_PX, THUMBNAIL_PX, 'scale', false) ??
    undefined;
  summary.imageFallback = mxcUrlToHttp(mx, image, useAuthentication) ?? undefined;
  return summary;
};

/** A post on X, Bluesky, Reddit or Rule34; undefined when its embeds are off or it failed. */
const summaryFromPost = async (
  url: string,
  options: SocialEmbedOptions,
): Promise<Summary | undefined> => {
  const post = await resolveSocialEmbed(url, options);
  if (post) {
    const [media] = post.media;
    const videoKind = media.gif ? LinkTileKind.Gif : LinkTileKind.Video;
    return {
      kind: media.type === 'video' ? videoKind : LinkTileKind.Image,
      site: post.authorName ?? post.authorHandle,
      title: post.text,
      image: media.thumbnailUrl ?? (media.type === 'image' ? media.url : undefined),
      imageFallback: media.type === 'image' ? media.url : undefined,
    };
  }

  // A post without pictures resolves to nothing above. Its text is in the same
  // answer, which both fetchers keep, so this costs no second request.
  const tweetId = options.twitter ? getTwitterId(url) : null;
  if (tweetId) {
    const tweet = await fetchVxTweet(tweetId);
    return { site: text(tweet?.user_name), title: text(tweet?.text) };
  }
  const bskyPost = options.bluesky ? getBskyPostInfo(url) : null;
  if (bskyPost) {
    const thread = (await fetchBskyPost(bskyPost.actor, bskyPost.rkey))?.thread;
    return {
      site: text(thread?.post?.author?.displayName) ?? text(thread?.post?.author?.handle),
      title: text(thread?.post?.record?.text),
    };
  }
  return undefined;
};

/**
 * What a grid tile says about a link: a picture, a title and where it goes.
 *
 * Asks only the sources `UrlPreviewCard` would ask for the same link under the
 * same settings, so a tile tells no host anything the full card would not.
 * With `mediaPreviews` false that is the homeserver's text and nothing else,
 * like the gated card.
 */
export const useLinkTile = (link: SentPreviewLink, mediaPreviews: boolean): LinkTile => {
  const { url, ts, bundled, homeserverPreview } = link;
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const [twitter] = useSetting(settingsAtom, 'useVxTwitter');
  const [bluesky] = useSetting(settingsAtom, 'useBlueskyEmbeds');
  const [rule34] = useSetting(settingsAtom, 'useRule34Embeds');
  const [reddit] = useSetting(settingsAtom, 'useRedditEmbeds');
  const [clientPreviewFallback] = useSetting(settingsAtom, 'clientPreviewFallback');
  const [usePiped] = useSetting(settingsAtom, 'usePiped');
  const [pipedInstance] = useSetting(settingsAtom, 'pipedInstance');
  const pipedBase = usePipedInstance(pipedInstance);

  const videoId = isYoutubeUrl(url) ? getYoutubeVideoId(url) : null;
  const youtube = useYoutubeMeta(mediaPreviews ? videoId : null, usePiped, pipedBase);

  const sent = bundled?.kind === BundledPreviewKind.Full ? bundled : undefined;
  const sentImage = useBundledImage(
    mediaPreviews ? sent?.encryptedImage : undefined,
    text(sent?.preview['og:image:type']),
  );

  const urlKind = kindFromUrl(url);
  const [summary, setSummary] = useState<Summary>();
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    let alive = true;
    setSummary(undefined);
    setSettled(false);

    const load = async (): Promise<Summary | undefined> => {
      if (mediaPreviews) {
        const post = await summaryFromPost(url, {
          twitter,
          bluesky,
          rule34,
          reddit,
          redditHomeserver: isTauri() ? undefined : homeserverRoute(mx, useAuthentication),
        }).catch(() => undefined);
        if (post) return post;
      }
      if (sent) return summaryFromPreview(mx, useAuthentication, sent.preview);
      // Homeservers refuse to preview audio files.
      if (!homeserverPreview || urlKind === LinkTileKind.Audio) return undefined;

      const preview = await getHomeserverUrlPreview(mx, url, ts).catch(() =>
        mediaPreviews && clientPreviewFallback ? fetchOgPreview(url) : undefined,
      );
      return preview
        ? summaryFromPreview(mx, useAuthentication, preview as IPreviewUrlResponse)
        : undefined;
    };

    load()
      .catch(() => undefined)
      .then((result) => {
        if (!alive) return;
        setSummary(result);
        setSettled(true);
      });
    return () => {
      alive = false;
    };
  }, [
    mx,
    useAuthentication,
    url,
    ts,
    sent,
    homeserverPreview,
    mediaPreviews,
    urlKind,
    twitter,
    bluesky,
    rule34,
    reddit,
    clientPreviewFallback,
  ]);

  const directImage =
    urlKind === LinkTileKind.Image || urlKind === LinkTileKind.Gif ? url : undefined;
  const image = sentImage ?? summary?.image ?? youtube.thumbnail ?? directImage;
  const title = youtube.title ?? summary?.title;

  // A player or a file is worth a tile even when nobody describes it.
  const hasContent = !!title || !!image || urlKind !== LinkTileKind.Link;
  let status = LinkTileStatus.Loading;
  if (hasContent) status = LinkTileStatus.Ready;
  else if (settled) status = LinkTileStatus.Empty;

  return {
    status,
    kind: urlKind === LinkTileKind.Link ? (summary?.kind ?? urlKind) : urlKind,
    site: youtube.author ?? summary?.site ?? hostnameOrUndefined(url) ?? url,
    title,
    image: mediaPreviews ? image : undefined,
    imageFallback: mediaPreviews ? (summary?.imageFallback ?? directImage) : undefined,
  };
};
