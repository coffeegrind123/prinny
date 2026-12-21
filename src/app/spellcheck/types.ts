export enum EnglishDialect {
  American = 'american',
  British = 'british',
  Australian = 'australian',
  Canadian = 'canadian',
  Indian = 'indian',
}

export type CheckerConfig = {
  dialect: EnglishDialect;
  /** Run Harper's grammar and style rules as well as its spelling rule. */
  grammar: boolean;
};

/** One problem in a text. Offsets are UTF-16, as `String.slice` counts. */
export type Issue = {
  start: number;
  end: number;
  spelling: boolean;
  message: string;
  /** What the problem's text could become, best first. An empty string deletes it. */
  fixes: string[];
};

export type WorkerRequest = { id: number; texts: string[]; config: CheckerConfig };

export type WorkerResponse =
  { type: 'ready' } | { type: 'result'; id: number; issues: Issue[][] } | { type: 'error' };
