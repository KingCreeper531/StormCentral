/** What the helper process answers (./worker): a source's warnings as they are now, or as they were kept over a restart. */
import { sourceOf } from "../../world/sources";
import { answered, type Answered, type Asked } from "./answered";
import { ask, gather, newMemory, type Ask, type Memory } from "./gather";
import { keptLists } from "./kept-lists";
import { beforeOf } from "./stay";

/** One for a process: what it remembers begins with the last lists that were kept. */
export function reader(how: Ask = ask, writeEveryMs?: number) {
  const memories = new Map<string, Memory>();
  let lists: ReturnType<typeof keptLists> | undefined;

  return async ({ source: id, now, dir, kept, again }: Asked): Promise<Answered> => {
    if (dir) lists ??= keptLists(dir, writeEveryMs);
    if (kept) return lists?.of(id, now) ?? { source: id, failed: "none kept" };
    const source = sourceOf(id)!;
    let memory = memories.get(id);
    if (!memory) memories.set(id, (memory = { ...newMemory(), before: beforeOf(lists?.of(id, now)) }));
    try {
      const got = answered(id, await gather(source, memory, now, how, again));
      lists?.got(got, now);
      const unkept = lists?.trouble();
      return unkept ? { ...got, unkept } : got;
    } catch (err) {
      return { source: id, failed: err instanceof Error ? err.message.slice(0, 200) : "?" };
    }
  };
}
