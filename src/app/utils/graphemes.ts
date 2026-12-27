// The project's TS lib predates Intl.Segmenter; every engine we ship on has it.
type GraphemeSegmenter = new (
  locale: undefined,
  options: { granularity: 'grapheme' },
) => { segment(input: string): Iterable<{ segment: string }> };

/** The characters of a text as a reader counts them: a family emoji is one. */
export const graphemes = (value: string): string[] => {
  const Segmenter = (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter;
  if (Segmenter) {
    const segmenter = new Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(value), (s) => s.segment);
  }
  return Array.from(value);
};
