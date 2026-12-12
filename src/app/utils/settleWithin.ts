/**
 * Waits for `work` for at most `ms`, and never rejects: for clean-up whose next step (clearing the
 * session, reloading) must happen whatever became of it.
 */
export const settleWithin = <T>(
  work: Promise<T>,
  ms: number,
): Promise<T | 'timeout' | 'failed'> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms);
  });
  return Promise.race([work.catch((): 'failed' => 'failed'), timeout]).finally(() =>
    clearTimeout(timer),
  );
};
