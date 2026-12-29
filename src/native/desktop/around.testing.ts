/** For tests: what the desktop app is around the built watcher (Host), with a clock and answers of the test's own. */
import vm from "node:vm";

export interface Shown {
  tag: string;
  title: string;
  body: string;
  at: number;
}

/** The app around it: time stands still but for `pass`. */
export function around(script: vm.Script, answer: (url: string, now: number) => unknown, saved: Record<string, string>, { site, at = Date.UTC(2026, 11, 28, 22, 11), showing = new Map(), said = () => {}, refuses = () => false, follows = false }: { site: string; at?: number; showing?: Map<string, Shown>; said?: (what: string, n: Shown, now: number) => void; refuses?: () => boolean; follows?: boolean }) {
  let now = at;
  const told: { title: string; body: string; tag: string; silent: boolean; stays: boolean }[] = [];
  const seen = { told, urls: [] as string[], kept: { ...saved } as Record<string, string | null>, tray: [] as { tooltip: string; badge?: string; iconDataUrl?: string }[], closed: [] as string[], log: [] as string[], broken: [] as string[] };
  const waiting: [number, unknown, number][] = [];
  const context = vm.createContext({
    host: {
      ask: (id: number, url: string) => {
        seen.urls.push(url);
        waiting.push([id, answer(url, now), now + 400]);
      },
      drop: () => {},
      keep: (k: string, v: string | null) => void (seen.kept[k] = v),
      notify: (n: string) => {
        const n1 = JSON.parse(n) as (typeof told)[0];
        told.push(n1);
        // As Windows does it: taken, and a moment later refused.
        if (refuses()) {
          setImmediate(() => context.refused(n1.tag));
          return true;
        }
        const shown = { tag: n1.tag, title: n1.title, body: n1.body, at: now };
        said(showing.has(n1.tag) ? "now" : n1.silent ? "silent" : "SOUND", shown, now);
        showing.set(n1.tag, shown);
        return true;
      },
      close: (tag: string) => {
        seen.closed.push(tag);
        if (showing.has(tag)) said("gone", showing.get(tag)!, now);
        showing.delete(tag);
      },
      showing: () => JSON.stringify([...showing.values()]),
      tray: (w: string) => seen.tray.push(JSON.parse(w)),
      log: (l: string) => seen.log.push(l),
      even: () => now,
      follows,
      broken: (why: string) => seen.broken.push(why),
    },
    clock: () => now,
  });
  // Its clock is ours. (The language's own Date otherwise.)
  vm.runInContext("Date = class extends Date { constructor(...a) { super(...(a.length ? a : [clock()])); } static now() { return clock(); } };", context);
  script.runInContext(context);
  const began = context.start(site, JSON.stringify(saved)) as boolean;
  async function pass(ms: number) {
    const until = now + ms;
    for (;;) {
      for (let quiet = 0; quiet < (waiting.length ? 25 : 6); quiet++) {
        await Promise.resolve();
        for (const [id, a, due] of waiting.splice(0)) {
          // It takes a moment, as everywhere: a round that comes just as often as answers are kept would get the old one.
          if (due > now) {
            waiting.push([id, a, due]);
            continue;
          }
          quiet = 0;
          const [status, body] = Array.isArray(a) ? a : a == null ? [null, ""] : [200, a];
          context.answered(id, status, JSON.stringify([["content-type", "application/json"]]), typeof body === "string" ? body : JSON.stringify(body));
        }
        await new Promise((r) => setImmediate(r));
      }
      const wait = context.turn() as number;
      if (now >= until) return;
      now = Math.min(until, now + Math.max(1, wait), ...waiting.map(([, , due]) => Math.max(now + 1, due)));
    }
  }
  return { ...seen, began, pass, moved: (lat: number, lon: number) => context.moved(lat, lon) as void, sleep: (ms: number) => void (now += ms), now: () => now };
}
