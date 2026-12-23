import { EventTimelineSet, MatrixEvent } from 'matrix-js-sdk';
import { getEditedEvent, getEventReactions } from './room';

/** How the timeline places a row; decided per render pass, not by the event. */
export type RowPlacement = {
  item: number;
  collapsed: boolean;
  groupHeadEventId: string;
  highlighted: boolean;
  editing: boolean;
};

type RowInputs = readonly unknown[];

/**
 * What an event shows. The SDK mutates events in place, so the event's identity says nothing:
 * decryption, an edit and a redaction each swap the content object instead.
 */
const eventInputs = (mEvent: MatrixEvent | undefined): unknown[] => {
  if (!mEvent) return [undefined];
  const redactedBecause = mEvent.getUnsigned().redacted_because;
  return [
    mEvent,
    mEvent.getType(),
    redactedBecause,
    // A redacted event answers with a new empty object on every call.
    redactedBecause ? undefined : mEvent.getContent(),
    mEvent.decryptionFailureReason,
  ];
};

/**
 * Everything a timeline row reads from its event while rendering. Two equal lists must draw the
 * same row. Whatever a row's components subscribe to themselves (reaction counts, receipts,
 * presence, polls, thread replies) is not listed.
 */
export const timelineRowInputs = (
  mEventId: string,
  mEvent: MatrixEvent,
  timelineSet: EventTimelineSet,
  placement: RowPlacement,
): RowInputs => {
  const reactions = getEventReactions(timelineSet, mEventId);
  const { replyEventId } = mEvent;
  return [
    placement.item,
    placement.collapsed,
    placement.groupHeadEventId,
    placement.highlighted,
    placement.editing,
    timelineSet,
    mEvent.status,
    // The server's timestamp replaces the local echo's.
    mEvent.getTs(),
    mEvent.threadRootId,
    replyEventId,
    reactions,
    // The row's menu offers "View Reactions" only while there are some.
    !!reactions?.getSortedAnnotationsByKey()?.length,
    ...eventInputs(mEvent),
    ...eventInputs(getEditedEvent(mEventId, mEvent, timelineSet)),
    ...eventInputs(replyEventId ? timelineSet.findEventById(replyEventId) : undefined),
  ];
};

export const sameInputs = (a: RowInputs, b: RowInputs): boolean =>
  a.length === b.length && a.every((value, index) => Object.is(value, b[index]));

/**
 * Keeps what each row rendered to, so a pass hands React the same element for a row that did not
 * change and React skips it. `scope` holds the values every row reads; a change drops all rows.
 *
 *   begin(scope) -> row(id, inputs, render) per row -> end()
 *
 * `end` forgets the rows the pass did not ask for, so the cache never outgrows the range.
 */
export class TimelineRowCache<T> {
  private scope: RowInputs = [];

  private rows = new Map<string, { inputs: RowInputs; result: T }>();

  private used = new Map<string, { inputs: RowInputs; result: T }>();

  begin(scope: RowInputs): void {
    if (!sameInputs(this.scope, scope)) {
      this.rows = new Map();
    }
    this.scope = scope;
    this.used = new Map();
  }

  row(id: string, inputs: RowInputs, render: () => T): T {
    const kept = this.rows.get(id);
    const entry = kept && sameInputs(kept.inputs, inputs) ? kept : { inputs, result: render() };
    this.used.set(id, entry);
    return entry.result;
  }

  end(): void {
    this.rows = this.used;
  }
}
