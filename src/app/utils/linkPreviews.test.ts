import { describe, expect, it } from 'vitest';
import {
  buildLinkRuns,
  isLinkOnlyBody,
  messagePreviewLinks,
  tileColumns,
  visibleTiles,
} from './linkPreviews';

const A = 'https://example.com/a';
const B = 'https://example.com/b';
const read = { readBundled: true, bundledOnly: false };

describe('messagePreviewLinks', () => {
  it('leaves out matrix.to links and stops at six', () => {
    const urls = Array.from({ length: 8 }, (_, i) => `https://example.com/${i}`);
    const links = messagePreviewLinks({}, ['https://matrix.to/#/@a:b', ...urls], read);
    expect(links.map((link) => link.url)).toEqual(urls.slice(0, 6));
  });

  it('lets a bundle decide which links get a card', () => {
    const content = { 'com.beeper.linkpreviews': [{ matched_url: B, 'og:title': 'B' }] };
    const links = messagePreviewLinks(content, [A, B], read);
    expect(links.map((link) => link.url)).toEqual([B]);
    expect(links[0].bundled).toBeDefined();
    expect(messagePreviewLinks(content, [A, B], { ...read, readBundled: false })).toHaveLength(2);
  });

  it('keeps the homeserver out of it when only sent previews are allowed', () => {
    const [link] = messagePreviewLinks({}, [A], { ...read, bundledOnly: true });
    expect(link.homeserverPreview).toBe(false);
  });
});

describe('isLinkOnlyBody', () => {
  it('accepts links and whitespace', () => {
    expect(isLinkOnlyBody(A)).toBe(true);
    expect(isLinkOnlyBody(` ${A}\n${B} `)).toBe(true);
  });

  it('refuses any other text', () => {
    expect(isLinkOnlyBody(`look ${A}`)).toBe(false);
    expect(isLinkOnlyBody(`<${A}>`)).toBe(false);
    expect(isLinkOnlyBody('')).toBe(false);
  });
});

type Row = { id: string; links?: string[]; joins: boolean };
const runs = (rows: Row[]) =>
  buildLinkRuns(
    rows,
    (row) => row.id,
    (row) => row.links,
    (row) => row.joins,
  );

describe('buildLinkRuns', () => {
  it('gives every link of the run to its last message', () => {
    const map = runs([
      { id: '1', links: [A], joins: false },
      { id: '2', links: [B], joins: true },
    ]);
    expect(map.get('1')).toEqual([]);
    expect(map.get('2')).toEqual([A, B]);
  });

  it('leaves a message on its own alone', () => {
    expect(runs([{ id: '1', links: [A, B], joins: false }]).size).toBe(0);
  });

  it('ends a run at a message that has other content', () => {
    const map = runs([
      { id: '1', links: [A], joins: false },
      { id: '2', joins: true },
      { id: '3', links: [B], joins: true },
    ]);
    expect(map.size).toBe(0);
  });

  it('starts a new run where the messages stop being grouped', () => {
    const map = runs([
      { id: '1', links: [A], joins: false },
      { id: '2', links: [B], joins: true },
      { id: '3', links: [A], joins: false },
      { id: '4', links: [B], joins: true },
    ]);
    expect([...map.keys()]).toEqual(['1', '2', '3', '4']);
    expect(map.get('4')).toEqual([A, B]);
  });
});

describe('the grid', () => {
  it('lays out pairs and squares in two columns, more in three', () => {
    expect([2, 3, 4, 5, 9].map((n) => tileColumns(n, false))).toEqual([2, 3, 2, 3, 3]);
    expect(tileColumns(9, true)).toBe(2);
  });

  it('keeps the last place for the count when there are too many', () => {
    expect(visibleTiles(12)).toEqual({ shown: 12, hidden: 0 });
    expect(visibleTiles(15)).toEqual({ shown: 11, hidden: 4 });
  });
});
