import { describe, expect, it } from 'vitest';
import { Fragment, createElement } from 'react';
import parse from 'html-react-parser';
import { renderToStaticMarkup } from 'react-dom/server';
import { withReadableTextColors } from './readableHtmlColors';

const render = (html: string) =>
  renderToStaticMarkup(
    createElement(
      Fragment,
      null,
      parse(
        html,
        withReadableTextColors({}, () => '#abcdef'),
      ),
    ),
  );

describe('withReadableTextColors', () => {
  it('passes a text colour through the readable mapping', () => {
    expect(render('<font style="color:#000001">x</font>')).toContain('color:#abcdef');
  });

  it('leaves a colour paired with its own background alone', () => {
    expect(render('<span style="background-color:#ffffff;color:#000001">x</span>')).toContain(
      'color:#000001',
    );
  });

  it('treats a background that is not a colour as no background', () => {
    expect(render('<span style="background-color: undefined; color: #000001">x</span>')).toContain(
      'color:#abcdef',
    );
  });

  it('leaves other elements alone', () => {
    expect(render('<b style="color:#000001">x</b>')).toContain('color:#000001');
  });
});
