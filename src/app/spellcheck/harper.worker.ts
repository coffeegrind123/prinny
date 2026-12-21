/// <reference lib="WebWorker" />
import { Dialect, LocalLinter, SuggestionKind } from 'harper.js';
import type { Lint, LintConfig } from 'harper.js';
import { slimBinary } from 'harper.js/slimBinary';
import { mergeIssues } from './text';
import { CheckerConfig, EnglishDialect, Issue, WorkerRequest, WorkerResponse } from './types';

/*
 * Harper in a worker of our own, not harper.js's `WorkerLinter`: that one
 * rebuilds each lint with wasm on the page's thread, so the 20 MB module is
 * loaded twice, and an exception in its worker is never answered, which leaves
 * its queue waiting forever. This sends plain objects and reports failures.
 */

declare const self: DedicatedWorkerGlobalScope;

const SPELLING_RULE = 'SpellCheck';

// Harper builds a second index the first time a word has no close match, which
// takes seconds. Any such word does; this one makes it happen before `ready`.
const NO_MATCH_WORD = 'suomenkielinen';

const DIALECTS: Record<EnglishDialect, Dialect> = {
  [EnglishDialect.American]: Dialect.American,
  [EnglishDialect.British]: Dialect.British,
  [EnglishDialect.Australian]: Dialect.Australian,
  [EnglishDialect.Canadian]: Dialect.Canadian,
  [EnglishDialect.Indian]: Dialect.Indian,
};

const post = (message: WorkerResponse) => self.postMessage(message);

let linter: LocalLinter | undefined;
let current: CheckerConfig | undefined;

const configure = async (config: CheckerConfig): Promise<LocalLinter> => {
  if (linter && current?.dialect === config.dialect && current.grammar === config.grammar) {
    return linter;
  }
  const dialect = DIALECTS[config.dialect];
  if (linter) {
    await linter.setDialect(dialect);
  } else {
    linter = new LocalLinter({ binary: slimBinary, dialect });
  }
  const rules: LintConfig = await linter.getDefaultLintConfig();
  if (!config.grammar) {
    Object.keys(rules).forEach((rule) => {
      rules[rule] = rule === SPELLING_RULE;
    });
  }
  await linter.setLintConfig(rules);
  current = config;
  return linter;
};

const toIssue = (rule: string, lint: Lint): Issue => {
  const span = lint.span();
  const problem = lint.get_problem_text();
  const fixes = lint.suggestions().map((suggestion) => {
    const text = suggestion.get_replacement_text();
    const kind = suggestion.kind();
    suggestion.free();
    return kind === SuggestionKind.InsertAfter ? problem + text : text;
  });
  const issue: Issue = {
    start: span.start,
    end: span.end,
    spelling: rule === SPELLING_RULE,
    message: lint.message(),
    fixes,
  };
  span.free();
  lint.free();
  return issue;
};

const check = async (harper: LocalLinter, text: string): Promise<Issue[]> => {
  // Harper's own `dedup` keeps one of two problems with a word, and can drop
  // the spelling one ("ofice" is then only ever "of ice").
  const byRule = await harper.organizedLints(text, { language: 'plaintext', dedup: false });
  return mergeIssues(
    Object.entries(byRule).flatMap(([rule, lints]) => lints.map((lint) => toIssue(rule, lint))),
  );
};

let warm = false;

const handle = async ({ id, texts, config }: WorkerRequest) => {
  const harper = await configure(config);
  if (!warm) {
    await check(harper, NO_MATCH_WORD);
    warm = true;
    post({ type: 'ready' });
  }
  const issues: Issue[][] = [];
  for (const text of texts) {
    issues.push(await check(harper, text));
  }
  post({ type: 'result', id, issues });
};

// The page sends one request at a time, so nothing here overlaps.
self.onmessage = (evt: MessageEvent<WorkerRequest>) => {
  handle(evt.data).catch((error) => {
    console.error('[spellcheck] Harper failed', error);
    post({ type: 'error' });
  });
};
