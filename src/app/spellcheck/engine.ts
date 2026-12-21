import { CheckerConfig, Issue, WorkerRequest, WorkerResponse } from './types';

/*
 * The page's side of the Harper worker. It starts on the first check, answers
 * from a cache where it can, and is shut down when unused: the worker holds
 * hundreds of megabytes, which a phone would rather have back.
 */

export enum EngineStatus {
  Idle = 'idle',
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

const IDLE_SHUTDOWN_MS = 5 * 60 * 1000;
const HIDDEN_SHUTDOWN_MS = 60 * 1000;
// Loading has no limit, since it includes a download. Once loaded, a check
// takes milliseconds and a dialect change seconds; this long means it is stuck.
const CHECK_TIMEOUT_MS = 60 * 1000;
const RETRY_AFTER_MS = 60 * 1000;
const CACHE_SIZE = 500;

type Job = { owner: object; texts: string[]; config: CheckerConfig; done: () => void };

export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate'> & {
  onmessage: ((evt: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((evt: ErrorEvent) => void) | null;
};

const cacheKey = (text: string, config: CheckerConfig): string =>
  `${config.dialect}|${config.grammar}|${text}`;

export class SpellcheckEngine {
  private worker?: WorkerLike;

  private status = EngineStatus.Idle;

  private failedAt = 0;

  private nextId = 0;

  private active?: Job & { id: number };

  private waiting: Job[] = [];

  private cache = new Map<string, Issue[]>();

  private listeners = new Set<() => void>();

  private timeout?: ReturnType<typeof setTimeout>;

  private shutdown?: ReturnType<typeof setTimeout>;

  constructor(private createWorker: () => WorkerLike) {}

  getStatus = (): EngineStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  cached(text: string, config: CheckerConfig): Issue[] | undefined {
    const key = cacheKey(text, config);
    const issues = this.cache.get(key);
    if (issues) {
      // Re-inserted, so that the oldest entry is the least recently used.
      this.cache.delete(key);
      this.cache.set(key, issues);
    }
    return issues;
  }

  /**
   * Check texts and call `done` once `cached` has them. A newer request from
   * the same owner replaces one that has not started; its `done` never runs.
   */
  check(owner: object, texts: string[], config: CheckerConfig, done: () => void): void {
    if (this.status === EngineStatus.Failed && Date.now() - this.failedAt < RETRY_AFTER_MS) {
      return;
    }
    this.cancel(owner);
    this.waiting.push({ owner, texts, config, done });
    this.next();
  }

  cancel(owner: object): void {
    this.waiting = this.waiting.filter((job) => job.owner !== owner);
  }

  handleVisibility(hidden: boolean): void {
    if (this.worker && !this.active) {
      this.scheduleShutdown(hidden ? HIDDEN_SHUTDOWN_MS : IDLE_SHUTDOWN_MS);
    }
  }

  private next(): void {
    if (this.active) return;
    const job = this.waiting.shift();
    if (!job) {
      this.scheduleShutdown(IDLE_SHUTDOWN_MS);
      return;
    }
    clearTimeout(this.shutdown);

    if (!this.worker) {
      try {
        this.worker = this.createWorker();
      } catch (error) {
        this.fail(error);
        return;
      }
      this.worker.onmessage = (evt) => this.handleMessage(evt.data);
      this.worker.onerror = (evt) => this.fail(evt.message);
      this.setStatus(EngineStatus.Loading);
    }
    this.nextId += 1;
    this.active = { ...job, id: this.nextId };
    if (this.status === EngineStatus.Ready) this.startTimeout();
    const request: WorkerRequest = { id: this.nextId, texts: job.texts, config: job.config };
    this.worker.postMessage(request);
  }

  private handleMessage(message: WorkerResponse): void {
    if (message.type === 'error') {
      this.fail('the worker reported an error');
      return;
    }
    if (message.type === 'ready') {
      this.setStatus(EngineStatus.Ready);
      this.startTimeout();
      return;
    }
    const job = this.active;
    if (!job || job.id !== message.id) return;
    clearTimeout(this.timeout);
    this.active = undefined;
    job.texts.forEach((text, i) => this.remember(text, job.config, message.issues[i]));
    job.done();
    this.next();
  }

  private remember(text: string, config: CheckerConfig, issues: Issue[]): void {
    this.cache.set(cacheKey(text, config), issues);
    if (this.cache.size > CACHE_SIZE) {
      const [oldest] = this.cache.keys();
      this.cache.delete(oldest);
    }
  }

  private startTimeout(): void {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.fail('a check timed out'), CHECK_TIMEOUT_MS);
  }

  private scheduleShutdown(delay: number): void {
    clearTimeout(this.shutdown);
    if (!this.worker) return;
    this.shutdown = setTimeout(() => {
      this.stop();
      this.setStatus(EngineStatus.Idle);
    }, delay);
  }

  private fail(reason: unknown): void {
    console.error('[spellcheck] falling back to the system spellchecker:', reason);
    // A wasm module that has thrown is not safe to call again. The texts are
    // remembered as clean so that one that crashes Harper is not sent twice.
    const job = this.active;
    if (job && this.status === EngineStatus.Ready) {
      job.texts.forEach((text) => this.remember(text, job.config, []));
    }
    this.stop();
    this.waiting = [];
    this.failedAt = Date.now();
    this.setStatus(EngineStatus.Failed);
  }

  private stop(): void {
    clearTimeout(this.timeout);
    clearTimeout(this.shutdown);
    this.worker?.terminate();
    this.worker = undefined;
    this.active = undefined;
  }

  private setStatus(status: EngineStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.listeners.forEach((listener) => listener());
  }
}

let shared: SpellcheckEngine | undefined;

export const getSpellcheckEngine = (): SpellcheckEngine => {
  if (!shared) {
    const engine = new SpellcheckEngine(
      () => new Worker(new URL('./harper.worker.ts', import.meta.url), { type: 'module' }),
    );
    document.addEventListener('visibilitychange', () => engine.handleVisibility(document.hidden));
    shared = engine;
  }
  return shared;
};
