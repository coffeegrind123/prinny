import { describe, expect, it } from 'vitest';
import { splitAfterPreviewedLinks } from './messageUrls';

const YT = 'https://www.youtube.com/watch?v=abc';
const SITE = 'https://example.com/page';

describe('splitAfterPreviewedLinks — plain body', () => {
  it('moves text typed after the link below the card', () => {
    expect(splitAfterPreviewedLinks(`${YT} look at this`, undefined, [YT])).toEqual({
      head: { body: YT },
      tail: { body: 'look at this' },
    });
  });

  it('does not split when nothing follows the link', () => {
    expect(splitAfterPreviewedLinks(YT, undefined, [YT])).toBeUndefined();
    expect(splitAfterPreviewedLinks(`${YT}  \n `, undefined, [YT])).toBeUndefined();
  });

  it('does not split without a previewed link', () => {
    expect(splitAfterPreviewedLinks('just text', undefined, [])).toBeUndefined();
  });

  it('keeps text before the link above the card', () => {
    expect(splitAfterPreviewedLinks(`watch ${YT} it is good`, undefined, [YT])).toEqual({
      head: { body: `watch ${YT}` },
      tail: { body: 'it is good' },
    });
  });

  it('splits after the last previewed link when there are several', () => {
    expect(splitAfterPreviewedLinks(`${YT} and ${SITE} both`, undefined, [YT, SITE])).toEqual({
      head: { body: `${YT} and ${SITE}` },
      tail: { body: 'both' },
    });
  });

  it('drops the line break between the link and the text', () => {
    expect(splitAfterPreviewedLinks(`${YT}\n\nsecond line`, undefined, [YT])).toEqual({
      head: { body: YT },
      tail: { body: 'second line' },
    });
  });

  it('ignores a copy of the link inside code', () => {
    const body = `${YT} see \`${YT}\``;
    expect(splitAfterPreviewedLinks(body, undefined, [YT])).toEqual({
      head: { body: YT },
      tail: { body: `see \`${YT}\`` },
    });
  });
});

describe('splitAfterPreviewedLinks — formatted body', () => {
  it('splits after an anchor at the top level', () => {
    const html = `<a href="${SITE}">${SITE}</a> <b>nice</b>`;
    expect(splitAfterPreviewedLinks(`${SITE} nice`, html, [SITE])).toEqual({
      head: { body: SITE, customBody: `<a href="${SITE}">${SITE}</a>` },
      tail: { body: 'nice', customBody: '<b>nice</b>' },
    });
  });

  it('finds an anchor whose text is not the URL', () => {
    const html = `<a href="${SITE}">the page</a> read it`;
    expect(splitAfterPreviewedLinks('[the page](x) read it', html, [SITE])).toEqual({
      head: { body: 'the page', customBody: `<a href="${SITE}">the page</a>` },
      tail: { body: 'read it', customBody: 'read it' },
    });
  });

  it('splits after a bare URL in the formatted text, escaping included', () => {
    const url = 'https://example.com/?a=1&b=2';
    const html = `<b>hey</b> https://example.com/?a=1&amp;b=2<br/>more`;
    expect(splitAfterPreviewedLinks(`hey ${url}\nmore`, html, [url])).toEqual({
      head: { body: `hey ${url}`, customBody: '<b>hey</b> https://example.com/?a=1&amp;b=2' },
      tail: { body: 'more', customBody: 'more' },
    });
  });

  it('does not split inside an open element', () => {
    const html = `<p><a href="${SITE}">${SITE}</a> inside</p>`;
    expect(splitAfterPreviewedLinks(`${SITE} inside`, html, [SITE])).toBeUndefined();
  });

  it('keeps the reply fallback in the head', () => {
    const html = `<mx-reply><blockquote>quoted</blockquote></mx-reply><a href="${SITE}">${SITE}</a> after`;
    expect(splitAfterPreviewedLinks(`${SITE} after`, html, [SITE])).toEqual({
      head: {
        body: SITE,
        customBody: `<mx-reply><blockquote>quoted</blockquote></mx-reply><a href="${SITE}">${SITE}</a>`,
      },
      tail: { body: 'after', customBody: 'after' },
    });
  });

  it('does not split when only markup follows the link', () => {
    const html = `<a href="${SITE}">${SITE}</a><br/>`;
    expect(splitAfterPreviewedLinks(SITE, html, [SITE])).toBeUndefined();
  });
});
