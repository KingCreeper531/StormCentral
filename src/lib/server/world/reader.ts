/** What the helper process answers (./worker): a source's warnings as they are now, or as they were kept over a restart. */
import { sourceOf } from "../../world/sources";
import { answered, type Answered, type Asked } from "./answered";
import { ask, gather, newMemory, type Ask, type Memory } from "./gather";
import { keptLists } from "./kept-lists";
import { beforeOf, packed } from "./stay";

/** What only a start needs isn't the app's. */
function forTheApp(got: Exclude<Answered, { failed: string }>): Answered {
  const app = { ...got };
  delete app.trail;
  delete app.emptySince;
  return app;
}

/** One for a process: what it remembers begins with the last lists that were kept. */
export function reader(how: Ask = ask, writeEveryMs?: number) {
  const memories = new Map<string, Memory>();
  let lists: ReturnType<typeof keptLists> | undefined;

  const answer = async ({ source: id, now, dir, kept, again }: Asked): Promise<Answered> => {
    if (dir) lists ??= keptLists(dir, writeEveryMs);
    if (kept) {
      const l = lists?.of(id, now);
      return l ? forTheApp(l) : { source: id, failed: "none kept" };
    }
    const source = sourceOf(id)!;
    let memory = memories.get(id);
    if (!memory) memories.set(id, (memory = { ...newMemory(), before: beforeOf(lists?.of(id, now)), emptySince: lists?.emptySince(id, now) }));
    try {
      const { empty, missing, came, anew, waitMs, ...got } = answered(id, await gather(source, memory, now, how, again));
      if (!empty) {
        lists?.got(got, now);
        memory.before = packed(got);
      } else {
        const since = memory.before?.emptySince ?? memory.emptySince;
        if (since != null) lists?.empty(id, since, now);
      }
      const unkept = lists?.trouble();
      return forTheApp({ ...got, empty, missing, came, anew, waitMs, ...(unkept && { unkept }) });
    } catch (err) {
      const { message, waitMs } = err instanceof Error ? (err as Error & { waitMs?: number }) : { message: "?" };
      return { source: id, failed: message.slice(0, 200), ...(waitMs != null && { waitMs }) };
    }
  };
  /** What isn't in the file yet, at once: this process ends. */
  return Object.assign(answer, { end: () => lists?.end() });
}
