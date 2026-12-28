export type TaskQueue = (task: () => Promise<void>, signal: AbortSignal) => Promise<void>;

/**
 * Runs at most `limit` tasks at a time and the rest in the order they were added. A task whose
 * signal aborts while it waits is dropped without being started.
 */
export const createTaskQueue = (limit: number): TaskQueue => {
  const waiting: (() => void)[] = [];
  let running = 0;

  const startNext = () => {
    if (running >= limit) return;
    const start = waiting.shift();
    if (!start) return;
    running += 1;
    start();
  };

  return (task, signal) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        resolve();
        return;
      }

      const start = () => {
        signal.removeEventListener('abort', drop);
        task()
          .then(resolve, reject)
          .finally(() => {
            running -= 1;
            startNext();
          });
      };
      const drop = () => {
        waiting.splice(waiting.indexOf(start), 1);
        resolve();
      };

      signal.addEventListener('abort', drop, { once: true });
      waiting.push(start);
      startNext();
    });
};
