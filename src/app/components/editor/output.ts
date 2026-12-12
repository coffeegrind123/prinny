import { Descendant, Editor, Text } from 'slate';
import { MatrixClient } from 'matrix-js-sdk';
import { sanitizeText } from '../../utils/sanitize';
import { BlockType } from './types';
import { CustomElement, MentionElement } from './slate';
import {
  canonicalFencedCodeBlocks,
  parseBlockMD,
  parseBlockMDDiscord,
  parseInlineMD,
  parseInlineMDDiscord,
  unescapeMarkdownBlockSequences,
  unescapeMarkdownInlineSequences,
} from '../../plugins/markdown';
import { findAndReplace } from '../../utils/findAndReplace';
import { sanitizeForRegex } from '../../utils/regex';
import { isUserId } from '../../utils/matrix';

export type OutputOptions = {
  allowTextFormatting?: boolean;
  allowInlineMarkdown?: boolean;
  allowBlockMarkdown?: boolean;
  /** Discord's markdown dialect (the discordMarkdown setting) instead of ours. */
  discordMarkdown?: boolean;
};

const textToCustomHtml = (node: Text, opts: OutputOptions): string => {
  let string = sanitizeText(node.text);
  if (opts.allowTextFormatting) {
    if (node.bold) string = `<strong>${string}</strong>`;
    if (node.italic) string = `<i>${string}</i>`;
    if (node.underline) string = `<u>${string}</u>`;
    if (node.strikeThrough) string = `<s>${string}</s>`;
    if (node.code) string = `<code>${string}</code>`;
    if (node.spoiler) string = `<span data-mx-spoiler>${string}</span>`;
  }

  if (opts.allowInlineMarkdown && string === sanitizeText(node.text)) {
    string = opts.discordMarkdown ? parseInlineMDDiscord(string) : parseInlineMD(string);
  }

  return string;
};

const elementToCustomHtml = (node: CustomElement, children: string): string => {
  switch (node.type) {
    case BlockType.Paragraph:
      return `${children}<br/>`;
    case BlockType.Heading:
      return `<h${node.level}>${children}</h${node.level}>`;
    case BlockType.CodeLine:
      return `${children}\n`;
    case BlockType.CodeBlock:
      return `<pre><code>${children}</code></pre>`;
    case BlockType.QuoteLine:
      return `${children}<br/>`;
    case BlockType.BlockQuote:
      return `<blockquote>${children}</blockquote>`;
    case BlockType.ListItem:
      return `<li><p>${children}</p></li>`;
    case BlockType.OrderedList:
      return `<ol>${children}</ol>`;
    case BlockType.UnorderedList:
      return `<ul>${children}</ul>`;

    case BlockType.Mention: {
      let fragment = node.id;

      if (node.eventId) {
        fragment += `/${node.eventId}`;
      }
      if (node.viaServers && node.viaServers.length > 0) {
        fragment += `?${node.viaServers.map((server) => `via=${server}`).join('&')}`;
      }

      const matrixTo = `https://matrix.to/#/${fragment}`;
      return `<a href="${encodeURI(matrixTo)}">${sanitizeText(node.name)}</a>`;
    }
    case BlockType.Emoticon:
      // `key` is escaped like every sibling attribute. The `mxc://` prefix test
      // constrains only the start of the string, so the remainder can still
      // carry a quote and close the attribute early — and an emoticon node can
      // be reconstructed from received HTML by the editor's parser (input.ts),
      // which makes the value remote input on the message-edit round trip.
      return node.key.startsWith('mxc://')
        ? // Spec (image packs): alt = the image's body, else the shortcode;
          // title = the shortcode.
          `<img data-mx-emoticon src="${sanitizeText(node.key)}" alt="${sanitizeText(
            node.alt || node.shortcode,
          )}" title="${sanitizeText(node.shortcode)}" height="32" />`
        : sanitizeText(node.key);
    case BlockType.Link:
      return `<a href="${encodeURI(node.href)}">${node.children}</a>`;
    case BlockType.Command:
      return `/${sanitizeText(node.command)}`;
    default:
      return children;
  }
};

const HTML_TAG_REG_G = /<([\w-]+)(?: [^>]*)?(?:(?:\/>)|(?:>.*?<\/\1>))/g;
const ignoreHTMLParseInlineMD = (text: string): string =>
  findAndReplace(
    text,
    HTML_TAG_REG_G,
    (match) => match[0],
    (txt) => parseInlineMD(txt),
  ).join('');
const ignoreHTMLParseInlineMDDiscord = (text: string): string =>
  findAndReplace(
    text,
    HTML_TAG_REG_G,
    (match) => match[0],
    (txt) => parseInlineMDDiscord(txt),
  ).join('');

// The quote markers arrive HTML-escaped; turn them back so the block rules see
// them. Discord's `>>>` needs all three, and a quote needs the space after it.
const unescapeQuoteMarker = (line: string, discord?: boolean): string =>
  discord
    ? line.replace(
        /^(\\*)(&gt;&gt;&gt;|&gt;)(?= |$)/,
        (_m, esc: string, gts: string) => `${esc}${'>'.repeat(gts.length / 4)}`,
      )
    : line.replace(/^(\\*)&gt;/, '$1>');

export const toMatrixCustomHTML = (
  node: Descendant | Descendant[],
  opts: OutputOptions,
): string => {
  let markdownLines = '';
  const parseMarkdownLines = (lines: string): string =>
    opts.discordMarkdown
      ? parseBlockMDDiscord(lines, ignoreHTMLParseInlineMDDiscord)
      : parseBlockMD(lines, ignoreHTMLParseInlineMD);
  const parseNode = (n: Descendant, index: number, targetNodes: Descendant[]) => {
    if (opts.allowBlockMarkdown && 'type' in n && n.type === BlockType.Paragraph) {
      const line = toMatrixCustomHTML(n, {
        ...opts,
        allowInlineMarkdown: false,
        allowBlockMarkdown: false,
      }).replace(/<br\/>$/, '\n');

      markdownLines += unescapeQuoteMarker(line, opts.discordMarkdown);
      if (index === targetNodes.length - 1) {
        return parseMarkdownLines(markdownLines);
      }
      return '';
    }

    const parsedMarkdown = parseMarkdownLines(markdownLines);
    markdownLines = '';
    const isCodeLine = 'type' in n && n.type === BlockType.CodeLine;
    if (isCodeLine) return `${parsedMarkdown}${toMatrixCustomHTML(n, {})}`;

    return `${parsedMarkdown}${toMatrixCustomHTML(n, { ...opts, allowBlockMarkdown: false })}`;
  };
  if (Array.isArray(node)) return node.map(parseNode).join('');
  if (Text.isText(node)) return textToCustomHtml(node, opts);

  const children = node.children.map(parseNode).join('');
  return elementToCustomHtml(node, children);
};

/** The @room pill pings everyone; its element holds the room's ID but reads `@room`. */
const isRoomPing = (node: MentionElement): boolean => node.name === '@room';

const elementToPlainText = (node: CustomElement, children: string): string => {
  switch (node.type) {
    case BlockType.Paragraph:
      return `${children}\n`;
    case BlockType.Heading:
      return `${children}\n`;
    case BlockType.CodeLine:
      return `${children}\n`;
    case BlockType.CodeBlock:
      // Fenced, for the same reason the markdown path is canonicalised: this
      // is the fallback other clients read, and an unfenced block arrives
      // there as ordinary prose — indentation, punctuation and all — with
      // nothing marking it as code. A block made with the toolbar or `mod+;`
      // used to send exactly that.
      return `\`\`\`\n${children.replace(/\n+$/, '')}\n\`\`\`\n`;
    case BlockType.QuoteLine:
      return `| ${children}\n`;
    case BlockType.BlockQuote:
      return `${children}\n`;
    case BlockType.ListItem:
      return `- ${children}\n`;
    case BlockType.OrderedList:
      return `${children}\n`;
    case BlockType.UnorderedList:
      return `${children}\n`;
    case BlockType.Mention:
      return isRoomPing(node) ? node.name : node.id;
    case BlockType.Emoticon:
      return node.key.startsWith('mxc://') ? `:${node.shortcode}:` : node.key;
    case BlockType.Link:
      return `[${node.children}](${node.href})`;
    case BlockType.Command:
      return `/${node.command}`;
    default:
      return children;
  }
};

const nodeToPlainText = (node: Descendant | Descendant[], isMarkdown: boolean): string => {
  if (Array.isArray(node)) return node.map((n) => nodeToPlainText(n, isMarkdown)).join('');
  if (Text.isText(node))
    return isMarkdown
      ? unescapeMarkdownBlockSequences(node.text, unescapeMarkdownInlineSequences)
      : node.text;

  const children = node.children.map((n) => nodeToPlainText(n, isMarkdown)).join('');
  return elementToPlainText(node, children);
};

/**
 * The message's plain-text `body`.
 *
 * In markdown mode the fences are normalised on the way out, so what goes on
 * the wire is standard CommonMark even when what was typed was not. This is
 * the fallback every client that does not render our `formatted_body` reads —
 * some of them by re-parsing it as markdown — so a shape only this client
 * understands is not a local convenience, it is a message that renders wrong
 * everywhere else. `` ```code``` `` on one line was arriving elsewhere as an
 * inline code span for exactly that reason. See
 * `canonicalFencedCodeBlocks`.
 *
 * Only the fences are touched. The rest of the body stays the sender's own
 * text, because it is their words and not a document this client gets to
 * rewrite.
 */
export const toPlainText = (node: Descendant | Descendant[], isMarkdown: boolean): string => {
  const text = nodeToPlainText(node, isMarkdown);
  return isMarkdown ? canonicalFencedCodeBlocks(text) : text;
};

/**
 * Check if customHtml is equals to plainText
 * by replacing `<br/>` with `/n` in customHtml
 * and sanitizing plainText before comparison
 * because text are sanitized in customHtml
 * @param customHtml string
 * @param plain string
 * @returns boolean
 */
export const customHtmlEqualsPlainText = (customHtml: string, plain: string): boolean =>
  customHtml.replace(/<br\/>/g, '\n') === sanitizeText(plain);

export const trimCustomHtml = (customHtml: string) => customHtml.replace(/<br\/>$/g, '').trim();

export const trimCommand = (cmdName: string, str: string) => {
  const cmdRegX = new RegExp(`^(\\s+)?(\\/${sanitizeForRegex(cmdName)})([^\\S\n]+)?`);

  const match = str.match(cmdRegX);
  if (!match) return str;
  return str.slice(match[0].length);
};

export type MentionsData = {
  room: boolean;
  users: Set<string>;
};
export const getMentions = (mx: MatrixClient, roomId: string, editor: Editor): MentionsData => {
  const mentionData: MentionsData = {
    room: false,
    users: new Set(),
  };

  const parseMentions = (node: Descendant): void => {
    if (Text.isText(node)) return;
    if (node.type === BlockType.CodeBlock) return;

    if (node.type === BlockType.Mention) {
      if (isRoomPing(node)) {
        mentionData.room = true;
      }

      if (isUserId(node.id) && node.id !== mx.getUserId()) {
        mentionData.users.add(node.id);
      }

      return;
    }

    node.children.forEach(parseMentions);
  };

  editor.children.forEach(parseMentions);

  return mentionData;
};
