import { EngineStatus, SpellcheckEngine } from './engine';
import {
  FieldHighlights,
  GRAMMAR_HIGHLIGHT,
  HighlightName,
  SPELLING_HIGHLIGHT,
} from './highlights';
import { carryIssues, detectEnglish, filterIssues, maskLines, maskTypedWord } from './text';
import { CheckerConfig, Issue } from './types';

const CHECK_DELAY_MS = 250;
const HIT_SLOP_PX = 3;

export type Caret = { line: number; offset: number };

/** How the checker reads and edits one kind of text field. */
export interface FieldAdapter {
  /** The text by line, and the caret when the field has one and nothing is selected. */
  read(): { lines: string[]; caret?: Caret };
  /** The rendered text, or undefined if it is not on screen as `read` returned it. */
  range(line: number, start: number, end: number): Range | undefined;
  replace(line: number, start: number, end: number, text: string): void;
}

export type FieldOptions = {
  config: CheckerConfig;
  /** Normalized words the reader accepted. */
  accepted: ReadonlySet<string>;
  /** What to assume while the text is too short to tell its language. */
  assumeEnglish: boolean;
};

export type FieldIssue = Issue & { line: number; text: string };

type CheckedLine = { text: string; issues: Issue[] };

/** Checks one text field and keeps its underlines on the right words. */
export class SpellcheckField {
  private options?: FieldOptions;

  private highlights = new FieldHighlights();

  private shown: { issue: FieldIssue; range: Range }[] = [];

  private previous: CheckedLine[] = [];

  private previousText = '';

  private caret = '';

  private typing = false;

  private focused = false;

  private english?: boolean;

  private frame?: number;

  private delay?: ReturnType<typeof setTimeout>;

  constructor(
    private adapter: FieldAdapter,
    private engine: SpellcheckEngine,
    private onUpdate: () => void,
  ) {}

  /** True while this checker, not the system's, should underline the field. */
  ownsUnderlines(): boolean {
    if (!this.options || this.engine.getStatus() === EngineStatus.Failed) return false;
    return this.english ?? this.options.assumeEnglish;
  }

  setOptions(options: FieldOptions | undefined): void {
    this.options = options;
    this.schedule();
  }

  setFocused(focused: boolean): void {
    this.focused = focused;
    this.schedule();
  }

  /** Re-read the field on the next frame, once a pending render is on screen. */
  schedule = (): void => {
    if (this.frame !== undefined) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      this.update();
    });
  };

  issueAt(x: number, y: number): { issue: FieldIssue; rect: DOMRect } | undefined {
    for (const { issue, range } of this.shown) {
      const rect = Array.from(range.getClientRects()).find(
        (r) =>
          x >= r.left - HIT_SLOP_PX &&
          x <= r.right + HIT_SLOP_PX &&
          y >= r.top - HIT_SLOP_PX &&
          y <= r.bottom + HIT_SLOP_PX,
      );
      if (rect) return { issue, rect };
    }
    return undefined;
  }

  /** Apply a fix, unless the text has changed under the menu. */
  fix(issue: FieldIssue, replacement: string): void {
    const line = this.adapter.read().lines[issue.line];
    if (line?.slice(issue.start, issue.end) !== issue.text) return;
    this.adapter.replace(issue.line, issue.start, issue.end, replacement);
    this.schedule();
  }

  destroy(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    clearTimeout(this.delay);
    this.engine.cancel(this);
    this.highlights.draw([]);
    this.shown = [];
  }

  private update(): void {
    clearTimeout(this.delay);
    const { options } = this;
    if (!options || this.engine.getStatus() === EngineStatus.Failed) {
      this.show([], []);
      this.retryLater();
      return;
    }

    const { lines, caret } = this.adapter.read();
    this.trackTyping(lines, caret);
    const masked = maskLines(lines);
    if (this.typing && this.focused && caret) {
      // An unfinished word is not a mistake yet.
      masked[caret.line] = maskTypedWord(masked[caret.line], caret.offset);
    }

    const results = masked.map((text) =>
      /\p{L}/u.test(text) ? this.engine.cached(text, options.config) : [],
    );
    const missing = masked.filter((_, i) => results[i] === undefined);
    if (missing.length === 0) {
      this.english = detectEnglish(masked, results as Issue[][], options.accepted) ?? this.english;
    }

    const checked = masked.map((text, i): CheckedLine => {
      const before = this.previous[i];
      return {
        text,
        issues: results[i] ?? (before ? carryIssues(before.text, text, before.issues) : []),
      };
    });
    this.previous = checked;

    const visible = this.ownsUnderlines()
      ? checked.map(({ text, issues }) => filterIssues(text, issues, options.accepted))
      : [];
    this.show(lines, visible);

    if (missing.length > 0) this.request(missing, options.config);
  }

  private request(texts: string[], config: CheckerConfig): void {
    // Loading Harper is expensive: wait until someone is going to write here.
    if (!this.focused && this.engine.getStatus() !== EngineStatus.Ready) return;
    this.delay = setTimeout(
      () => this.engine.check(this, Array.from(new Set(texts)), config, this.schedule),
      CHECK_DELAY_MS,
    );
  }

  /** After a failure, typing asks for another start; the engine limits how often. */
  private retryLater(): void {
    if (!this.options || !this.focused) return;
    this.engine.check(this, [''], this.options.config, this.schedule);
  }

  private trackTyping(lines: string[], caret?: Caret): void {
    const text = lines.join('\n');
    const position = caret ? `${caret.line}:${caret.offset}` : '';
    if (text !== this.previousText) {
      this.typing = true;
    } else if (position !== this.caret) {
      this.typing = false;
    }
    this.previousText = text;
    this.caret = position;
  }

  private show(lines: string[], issues: Issue[][]): void {
    this.shown = issues.flatMap((lineIssues, line) =>
      lineIssues.flatMap((issue) => {
        const range = this.adapter.range(line, issue.start, issue.end);
        if (!range) return [];
        const text = lines[line].slice(issue.start, issue.end);
        return [{ issue: { ...issue, line, text }, range }];
      }),
    );
    this.highlights.draw(
      this.shown.map(({ issue, range }) => {
        const name: HighlightName = issue.spelling ? SPELLING_HIGHLIGHT : GRAMMAR_HIGHLIGHT;
        return { name, range };
      }),
    );
    this.onUpdate();
  }
}
