import { useMemo } from 'react';
import parse, { HTMLReactParserOptions } from 'html-react-parser';
import Linkify from 'linkify-react';
import { Opts } from 'linkifyjs';
import { MessageEmptyContent } from './content';
import { sanitizeCustomHtml } from '../../utils/sanitize';
import { highlightText, scaleSystemEmoji } from '../../plugins/react-custom-html-parser';
import { unwrapOptOutUrls, unwrapOptOutUrlsHtml } from '../../utils/messageUrls';
import { stripUnsafeTextChars } from '../../utils/unsafeText';
import { withReadableTextColors } from '../../plugins/readableHtmlColors';
import { useReadableColor } from '../../hooks/useReadableColor';

type RenderBodyProps = {
  body: string;
  customBody?: string;

  highlightRegex?: RegExp;
  htmlReactParserOptions: HTMLReactParserOptions;
  linkifyOpts: Opts;
};
export function RenderBody({
  body,
  customBody,
  highlightRegex,
  htmlReactParserOptions,
  linkifyOpts,
}: RenderBodyProps) {
  const readable = useReadableColor();
  const parserOptions = useMemo(
    () => withReadableTextColors(htmlReactParserOptions, readable),
    [htmlReactParserOptions, readable],
  );

  if (body === '' && !customBody) return <MessageEmptyContent />;
  if (customBody) {
    return parse(
      sanitizeCustomHtml(unwrapOptOutUrlsHtml(stripUnsafeTextChars(customBody))),
      parserOptions,
    );
  }
  const shown = unwrapOptOutUrls(stripUnsafeTextChars(body));
  return (
    <Linkify options={linkifyOpts}>
      {highlightRegex
        ? highlightText(highlightRegex, scaleSystemEmoji(shown))
        : scaleSystemEmoji(shown)}
    </Linkify>
  );
}
