// Argument parsing for the slash commands in hooks/useCommands.ts.

/**
 * `/jumptodate` input: `YYYY-MM-DD` is midnight local time, as in the Jump to
 * Time dialog (Element reads it as midnight UTC). Anything else `Date.parse`
 * understands, such as `2026-12-19T14:30`, is taken as it is.
 */
export const parseJumpDate = (input: string): number | undefined => {
  const text = input.trim();
  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [year, month, day] = dateOnly.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    // new Date(2026, 1, 31) rolls over to March 3 instead of failing.
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return undefined;
    }
    return date.getTime();
  }

  if (text === '') {
    return undefined;
  }
  const ts = Date.parse(text);
  return Number.isNaN(ts) ? undefined : ts;
};

/** `/msg <user-id> [<message>]`: the message keeps its own spacing and line breaks. */
export const parseMsgArgs = (payload: string): { userId: string; message: string } => {
  const match = payload.trim().match(/^(\S+)\s*([\s\S]*)$/);
  if (!match) {
    return { userId: '', message: '' };
  }
  return { userId: match[1], message: match[2] };
};

/**
 * `/verify <device-id> <device-fingerprint>`. Spaces inside the fingerprint are
 * dropped: Element shows it in groups of four, and a copy of that keeps them.
 */
export const parseVerifyArgs = (
  payload: string,
): { deviceId: string; fingerprint: string } | undefined => {
  const match = payload.trim().match(/^(\S+)\s+(\S[\s\S]*)$/);
  if (!match) {
    return undefined;
  }
  return { deviceId: match[1], fingerprint: match[2].replace(/\s+/g, '') };
};
