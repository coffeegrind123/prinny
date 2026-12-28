import { IContent, MsgType } from 'matrix-js-sdk';

/** Fewer than this is a picture on its own. */
const MIN_RUN = 2;

/**
 * True for a picture or video with nothing else to it, which can stand as a tile among others.
 * A caption is text that belongs under its own picture.
 */
export const isTileContent = (content: IContent): boolean => {
  const { msgtype, body, filename, info } = content;
  if (msgtype !== MsgType.Image && msgtype !== MsgType.Video) return false;
  if (typeof (content.file?.url ?? content.url) !== 'string') return false;
  if (typeof filename === 'string' && filename !== body) return false;
  // Drawn as a file card otherwise; see MVideo.
  if (msgtype === MsgType.Video) {
    return typeof info?.mimetype === 'string' && info.mimetype.startsWith('video');
  }
  return true;
};

/**
 * Splits rows into runs of tiles and everything else, in order; a run has two rows or more.
 *
 * `joinsPrevious` says whether the timeline groups a row with the one above it.
 */
export const splitMediaRuns = <Row>(
  rows: Row[],
  isTile: (row: Row) => boolean,
  joinsPrevious: (row: Row) => boolean,
): Row[][] => {
  const runs: Row[][] = [];
  let open: Row[] | undefined;

  rows.forEach((row) => {
    if (!isTile(row)) {
      open = undefined;
      return;
    }
    if (open && joinsPrevious(row)) {
      open.push(row);
      return;
    }
    open = [row];
    runs.push(open);
  });

  return runs.filter((run) => run.length >= MIN_RUN);
};

/**
 * Names each run so that it keeps its name while it changes: older pictures load in front of it,
 * new ones arrive, one is deleted, a sent one gets its real id. React would otherwise build the
 * whole grid again, and every picture in it would load anew.
 */
export const nameMediaRuns = (
  runs: string[][],
  previous: ReadonlyMap<string, string>,
): { names: string[]; byId: Map<string, string> } => {
  const taken = new Set<string>();
  const byId = new Map<string, string>();
  const names = runs.map((ids) => {
    // A run that was split in two: only one half can keep the name.
    const kept = ids.map((id) => previous.get(id)).find((name) => name && !taken.has(name));
    const name = kept ?? ids.find((id) => !taken.has(id)) ?? ids[0];
    taken.add(name);
    ids.forEach((id) => byId.set(id, name));
    return name;
  });
  return { names, byId };
};
