/**
 * An emoji's shortcode as `:name:` for display. Clients disagree on whether
 * the colons are part of a custom emoji's `title`: we send `cat_wave`,
 * Element sends `:cat_wave:`. Wrapping either blindly showed `::cat_wave::`.
 */
export const shortcodeLabel = (shortcode: string | undefined): string => {
  const name = (shortcode ?? '').replace(/^:+|:+$/g, '');
  return `:${name || 'unknown'}:`;
};
