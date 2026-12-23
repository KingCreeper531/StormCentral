/**
 * Jobs one at a time, for work that's asked for faster than it gets done. Of
 * those that wait while one runs, only the newest gets its turn: the others
 * come back as null, without having started.
 */
export function newestOnly<T>(): (job: () => Promise<T>) => Promise<T | null> {
  let running = false;
  let next: { start: () => Promise<void>; skip: () => void } | null = null;
  const turns = async () => {
    running = true;
    while (next) {
      const { start } = next;
      next = null;
      await start();
    }
    running = false;
  };
  return (job) =>
    new Promise((resolve, reject) => {
      next?.skip();
      next = { start: () => job().then(resolve, reject), skip: () => resolve(null) };
      if (!running) void turns();
    });
}
