import "server-only";

/** At most `atOnce` run; `inLine` more wait their turn, and give up when it comes after `until`. */
export function turns(atOnce: number, inLine: number, whose: string) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function inTurn<T>(until: number, run: () => Promise<T>): Promise<T> {
    if (waiting.length >= inLine) throw new Error(`Too many ${whose} are being asked for`);
    if (running >= atOnce) await new Promise<void>((go) => waiting.push(go));
    else running++;
    try {
      if (Date.now() > until) throw new Error(`Waited too long for ${whose}`);
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
