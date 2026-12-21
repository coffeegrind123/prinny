import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineStatus, SpellcheckEngine, WorkerLike } from './engine';
import { CheckerConfig, EnglishDialect, WorkerRequest, WorkerResponse } from './types';

const config: CheckerConfig = { dialect: EnglishDialect.American, grammar: false };

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;

  onerror: WorkerLike['onerror'] = null;

  sent: WorkerRequest[] = [];

  terminate = vi.fn();

  postMessage(request: WorkerRequest) {
    this.sent.push(request);
  }

  reply(message: WorkerResponse) {
    this.onmessage?.({ data: message } as MessageEvent<WorkerResponse>);
  }

  answer() {
    const { id, texts } = this.sent[this.sent.length - 1];
    this.reply({ type: 'result', id, issues: texts.map(() => []) });
  }
}

const setup = () => {
  const workers: FakeWorker[] = [];
  const engine = new SpellcheckEngine(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  return { engine, workers };
};

describe('SpellcheckEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts on the first check and caches the answer', () => {
    const { engine, workers } = setup();
    const done = vi.fn();
    expect(engine.getStatus()).toBe(EngineStatus.Idle);
    engine.check({}, ['a'], config, done);
    expect(engine.getStatus()).toBe(EngineStatus.Loading);
    workers[0].reply({ type: 'ready' });
    workers[0].answer();
    expect(done).toHaveBeenCalledOnce();
    expect(engine.cached('a', config)).toEqual([]);
    expect(engine.cached('a', { ...config, grammar: true })).toBeUndefined();
  });

  it('sends only the newest waiting request of a field', () => {
    const { engine, workers } = setup();
    const field = {};
    const stale = vi.fn();
    engine.check(field, ['a'], config, vi.fn());
    engine.check(field, ['ab'], config, stale);
    engine.check(field, ['abc'], config, vi.fn());
    workers[0].reply({ type: 'ready' });
    workers[0].answer();
    workers[0].answer();
    expect(workers[0].sent.map((r) => r.texts)).toEqual([['a'], ['abc']]);
    expect(stale).not.toHaveBeenCalled();
  });

  it('fails when a check hangs, waits, then starts a new worker', () => {
    const { engine, workers } = setup();
    engine.check({}, ['a'], config, vi.fn());
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(engine.getStatus()).toBe(EngineStatus.Loading);
    workers[0].reply({ type: 'ready' });
    vi.advanceTimersByTime(60 * 1000);
    expect(engine.getStatus()).toBe(EngineStatus.Failed);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    // The text that hung it is not sent again.
    expect(engine.cached('a', config)).toEqual([]);

    engine.check({}, ['b'], config, vi.fn());
    expect(workers).toHaveLength(1);
    vi.advanceTimersByTime(60 * 1000);
    engine.check({}, ['b'], config, vi.fn());
    expect(workers).toHaveLength(2);
  });

  it('gives the memory back when unused, sooner in the background', () => {
    const { engine, workers } = setup();
    engine.check({}, ['a'], config, vi.fn());
    workers[0].reply({ type: 'ready' });
    workers[0].answer();
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    engine.handleVisibility(true);
    vi.advanceTimersByTime(60 * 1000);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(engine.getStatus()).toBe(EngineStatus.Idle);
  });
});
