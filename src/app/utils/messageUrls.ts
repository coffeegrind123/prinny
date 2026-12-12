import { URL_REG } from './regex';
import { trimReplyFromFormattedBody } from './room';
import { decodeHtmlEntities } from './htmlText';

/**
 * Which links in a message get a preview card.
 *
 * Scanning the plain `body` with a regex is not enough on its own, because the
 * plain body is prose — it is whatever the sending client thought a human
 * should read, and it is allowed to disagree with the actual link target. The
 * failure that motivated this is a link whose path contains spaces:
 *
 *   body:           https://host/misc/12 - Pan Sonic - Tykitys.mp3
 *   formatted_body: <a href="https://host/misc/12%20-%20Pan%20Sonic%20-%20Tykitys.mp3">…</a>
 *
 * A URL regex has to stop at the first space, so the body scan yields
 * `https://host/misc/12` — a URL that 404s, has no file extension, and
 * therefore never reaches the direct-audio player. The card silently degrades
 * to a dead generic preview of a URL nobody sent. The same mismatch happens
 * with `<https://…>` bracket-wrapped links (trailing `>` swallowed into the
 * match) and with markdown-style links whose text is not the target at all.
 *
 * The anchor hrefs in `formatted_body` are the real targets, so they win. The
 * body scan is still consulted, because plenty of clients emit a formatted
 * body that leaves bare URLs un-anchored (`<b>look</b> https://example.com`),
 * and those links would otherwise lose their preview.
 */

// Only `href` on an anchor, and only quoted values. Regex rather than
// DOMParser because this runs on every rendered message in the timeline and
// `parseFromString` on each one is a per-message DOM build; the value is
// re-validated as a web URL below, and nothing here is injected anywhere.
const ANCHOR_HREF_REG = /<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

const HTTP_SCHEME_REG = /^https?:\/\//i;

/**
 * Code is quoted text, not a link the sender is pointing at.
 *
 * A URL inside a fenced block or an inline span is being *shown* — a config
 * line, a curl command, an example endpoint — and previewing it is both noise
 * and a request the sender never asked us to make.
 *
 * Both halves of the extraction have to know about it, and they see the code
 * differently:
 *
 *  - the formatted body marks it up (`<pre><code>…`, `<code>…`), so those
 *    regions are cut before the anchor scan;
 *  - the plain body may still carry the ```` ``` ```` fences and backticks that
 *    produced it — Element sends the markdown source as `body` — so the same
 *    regions are cut there too.
 *
 * Neither is enough alone, because a body is allowed to disagree with its
 * formatting, and one client in particular does: our own composer serialises a
 * code block to `body` *without* its fences (`elementToPlainText`), so the
 * plain text of a cinny-sent block is a bare URL on a line of its own with
 * nothing to mark it as code. That is exactly the message that reported this.
 * So the text inside the formatted body's code regions is kept as well, and any
 * body-scanned URL found in it is dropped — the formatting is the authority on
 * what was code, whatever the body looks like.
 *
 * A link that is quoted *and* sent for real in the same message survives: it is
 * an anchor outside the code region, and only the body scan is filtered.
 */

// `<pre>` covers the block form (`<pre><code>`), `<code>` the inline one. Both
// are matched lazily so consecutive blocks stay separate regions.
const HTML_CODE_REG = /<pre[\s\S]*?<\/pre\s*>|<code[\s\S]*?<\/code\s*>/gi;
const HTML_CODE_SPLIT_REG = /(<pre[\s\S]*?<\/pre\s*>|<code[\s\S]*?<\/code\s*>)/gi;

const HTML_TAG_REG = /<[^>]*>/g;

// A fence opens on a line of its own (``` or ~~~, any length) and closes on the
// next line carrying the same marker — or at the end of the message, which is
// how a half-typed block renders. The opening run is captured so ``` inside a
// ~~~ block does not close it.
const FENCED_CODE_REG =
  /(^|\n)[ \t]*(```+|~~~+)[^\n]*(?:\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)|$)/g;

// Inline spans: a run of backticks closed by an equal-length run. Runs are
// matched longest-first by the greedy `+`, so a ``double`` span is not read as
// two single ones. Applied after the fences, whose backticks are already gone.
const INLINE_CODE_REG = /(`+)[\s\S]*?\1/g;

type FormattedBodyCode = {
  /** The formatted body with every code region replaced by a space. */
  withoutCode: string;
  /** The plain text those regions held, entity-decoded, for matching body URLs. */
  codeText: string;
};

const splitHtmlCode = (formattedBody: string): FormattedBodyCode => {
  if (!formattedBody.includes('<code') && !formattedBody.includes('<pre')) {
    return { withoutCode: formattedBody, codeText: '' };
  }

  const codeParts: string[] = [];
  const withoutCode = formattedBody.replace(HTML_CODE_REG, (region) => {
    codeParts.push(region);
    return ' ';
  });

  return {
    withoutCode,
    codeText: decodeHtmlEntities(codeParts.join(' ').replace(HTML_TAG_REG, ' ')),
  };
};

// Cut regions become a space rather than nothing, so the text either side of a
// span cannot fuse into something that scans as a URL.
const stripMarkdownCode = (body: string): string => {
  if (!body.includes('`') && !body.includes('~~~')) return body;
  return body.replace(FENCED_CODE_REG, ' ').replace(INLINE_CODE_REG, ' ');
};

const anchorHrefs = (formattedBody: string): string[] => {
  // Cheap bail-out for the overwhelmingly common case of a formatted body with
  // no links in it at all, so the scan below only runs where it can pay off.
  if (!formattedBody.includes('href')) return [];

  const hrefs: string[] = [];
  ANCHOR_HREF_REG.lastIndex = 0;
  let match = ANCHOR_HREF_REG.exec(formattedBody);
  while (match !== null) {
    const raw = match[1] ?? match[2] ?? '';
    const href = decodeHtmlEntities(raw).trim();
    // http(s) only: `mailto:`, `matrix:` and relative hrefs are not previewable
    // and must never be handed to a fetch.
    if (HTTP_SCHEME_REG.test(href)) hrefs.push(href);
    match = ANCHOR_HREF_REG.exec(formattedBody);
  }
  return hrefs;
};

/**
 * A link written as `<https://…>` opts out of its preview, the convention
 * Discord users bring with them. The brackets survive in the plain body; in the
 * formatted body they are either escaped text around the link (our composer)
 * or consumed by a markdown autolink, leaving a bare anchor (Element), which
 * is why the plain body's wrapped links also veto matching anchors.
 */
const WRAPPED_BODY_URL_REG = /<(https?:\/\/[^\s<>]+)>/g;
const WRAPPED_HTML_URL_REG = /&lt;((?:<a\s[^>]*>)?(https?:\/\/[^\s<>]+?)(?:<\/a\s*>)?)&gt;/gi;

const wrappedUrls = (body: string, formattedBody: string): Set<string> => {
  const urls = new Set<string>();
  Array.from(body.matchAll(WRAPPED_BODY_URL_REG)).forEach((m) => urls.add(m[1]));
  Array.from(formattedBody.matchAll(WRAPPED_HTML_URL_REG)).forEach((m) =>
    urls.add(decodeHtmlEntities(m[2])),
  );
  return urls;
};

/**
 * The brackets did their job by suppressing the preview; drop them from the
 * displayed text. Code regions keep them, being shown literally.
 */
export const unwrapOptOutUrls = (body: string): string => body.replace(WRAPPED_BODY_URL_REG, '$1');

export const unwrapOptOutUrlsHtml = (html: string): string => {
  if (!html.includes('&lt;')) return html;
  // Split on the code regions; with the capture group they land at odd indices.
  return html
    .split(HTML_CODE_SPLIT_REG)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(WRAPPED_HTML_URL_REG, '$1')))
    .join('');
};

/**
 * True when a body-scanned URL is the damaged twin of a link we already have
 * from an anchor, rather than a distinct link of its own:
 *
 *  - the anchor href starts with it — the body scan truncated it (spaces);
 *  - it contains the anchor href — the body scan over-ran it (`<url>`, or a
 *    trailing character the anchor does not have).
 *
 * Either way the anchor is the accurate one and the body's version would only
 * add a second, broken card for the same link.
 */
const supersededByAnchor = (bodyUrl: string, hrefs: string[]): boolean =>
  hrefs.some((href) => href === bodyUrl || href.startsWith(bodyUrl) || bodyUrl.includes(href));

export const extractPreviewUrls = (body: string, formattedBody?: string): string[] => {
  // `body` reaches this function with the reply fallback already trimmed; the
  // formatted body must get the same treatment or a reply would preview every
  // link in the message it quotes, none of which the replier sent.
  const { withoutCode, codeText } =
    typeof formattedBody === 'string'
      ? splitHtmlCode(trimReplyFromFormattedBody(formattedBody))
      : { withoutCode: '', codeText: '' };

  const optedOut = wrappedUrls(body, withoutCode);
  const hrefs = typeof formattedBody === 'string' ? anchorHrefs(withoutCode) : [];
  const bodyUrls = stripMarkdownCode(body).replace(WRAPPED_BODY_URL_REG, ' ').match(URL_REG) ?? [];

  const urls = hrefs.filter((href) => !optedOut.has(href));
  bodyUrls.forEach((bodyUrl) => {
    // The formatting says this one was code, even where the body does not.
    if (codeText.includes(bodyUrl)) return;
    if (optedOut.has(bodyUrl)) return;
    if (!supersededByAnchor(bodyUrl, hrefs)) urls.push(bodyUrl);
  });

  return [...new Set(urls)];
};

/**
 * Where a message's text is cut so that what was typed after its previewed
 * links renders below their cards instead of trailing the link:
 *
 *   https://youtu.be/x look at this      →   https://youtu.be/x
 *                                            [ card ]
 *                                            look at this
 *
 * The cut is right after the last previewed link; text before or between links
 * stays above the cards, since it introduces them. Only text after the link
 * moves, so a message that ends in its link is left whole.
 *
 * A formatted body is cut only at its top level. Cutting inside an element
 * (`<p>`, `<li>`, a quote) would mean re-balancing markup this client did not
 * write, so such a message keeps the old layout.
 */
export type MessageTextPart = { body: string; customBody?: string };
export type PreviewSplit = { head: MessageTextPart; tail: MessageTextPart };

const VOID_TAGS = new Set(['br', 'img', 'hr', 'wbr']);
const TAG_REG = /<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/g;
const ANCHOR_REG = /<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>[\s\S]*?<\/a\s*>/gi;
const LEADING_BREAKS_REG = /^(?:\s|<br\s*\/?>)+/i;
const TRAILING_BREAKS_REG = /(?:\s|<br\s*\/?>)+$/i;
const BR_REG = /<br\s*\/?>/gi;

// Same-length blanking keeps every index valid in the original string.
const blank = (region: string): string => ' '.repeat(region.length);

const escapeHtmlText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const htmlToText = (html: string): string =>
  decodeHtmlEntities(html.replace(BR_REG, '\n').replace(HTML_TAG_REG, '')).trim();

const isTopLevel = (html: string): boolean => {
  const open: string[] = [];
  Array.from(html.matchAll(TAG_REG)).forEach(([, closing, rawName, selfClosing]) => {
    const name = rawName.toLowerCase();
    if (VOID_TAGS.has(name) || selfClosing) return;
    if (!closing) {
      open.push(name);
      return;
    }
    const at = open.lastIndexOf(name);
    if (at !== -1) open.length = at;
  });
  return open.length === 0;
};

const splitPlain = (body: string, urls: string[]): PreviewSplit | undefined => {
  const masked = body.replace(FENCED_CODE_REG, blank).replace(INLINE_CODE_REG, blank);
  const end = Math.max(
    ...urls.map((url) => {
      const at = masked.lastIndexOf(url);
      return at === -1 ? -1 : at + url.length;
    }),
  );
  if (end < 0) return undefined;

  const tail = body.slice(end).trim();
  if (tail === '') return undefined;
  return { head: { body: body.slice(0, end).trimEnd() }, tail: { body: tail } };
};

const splitHtml = (html: string, urls: string[]): PreviewSplit | undefined => {
  const withoutCode = html.replace(HTML_CODE_REG, blank);
  const wanted = new Set(urls);
  let end = -1;

  Array.from(withoutCode.matchAll(ANCHOR_REG)).forEach((m) => {
    const href = decodeHtmlEntities(m[1] ?? m[2] ?? '').trim();
    if (wanted.has(href)) end = Math.max(end, (m.index ?? 0) + m[0].length);
  });

  // Bare URLs in the text: tags are blanked too, so an href attribute is not
  // mistaken for text.
  const textOnly = withoutCode.replace(HTML_TAG_REG, blank);
  urls.forEach((url) => {
    [escapeHtmlText(url), url].forEach((form) => {
      const at = textOnly.lastIndexOf(form);
      if (at !== -1) end = Math.max(end, at + form.length);
    });
  });

  if (end < 0 || !isTopLevel(html.slice(0, end))) return undefined;

  const tailHtml = html.slice(end).replace(LEADING_BREAKS_REG, '');
  const tailBody = htmlToText(tailHtml);
  if (tailBody === '' && !/<img\s/i.test(tailHtml)) return undefined;

  const headHtml = html.slice(0, end).replace(TRAILING_BREAKS_REG, '');
  return {
    head: { body: htmlToText(trimReplyFromFormattedBody(headHtml)), customBody: headHtml },
    tail: { body: tailBody, customBody: tailHtml },
  };
};

export const splitAfterPreviewedLinks = (
  body: string,
  customBody: string | undefined,
  urls: string[],
): PreviewSplit | undefined => {
  if (urls.length === 0) return undefined;
  return typeof customBody === 'string' ? splitHtml(customBody, urls) : splitPlain(body, urls);
};
